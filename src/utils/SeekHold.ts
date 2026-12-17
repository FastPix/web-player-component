import {
  hideLoaderWhenFramesMove,
  showLoaderForSeek,
} from "./DomVisibilityManager";
import { isChromecastConnected } from "./CastHandler";

// Seek hold: when a playing video seeks somewhere that isn't buffered, freeze
// the clock (playbackRate 0), keep the loader up, and restore the rate only
// once there is media to play.
//
// Audio and video arrive separately (alt-audio renditions). A 4 s audio
// segment is ~60 KB, the matching 1080p video segment ~1.6 MB, so audio lands
// first. Left running, the element starts the clock and the audio while the
// picture is still missing: frozen frame, sound running, then a jump when
// video catches up. At rate 0 nothing advances and nothing is heard.
//
// Rate 0, not pause(): the element stays "playing", so no pause/play events
// fire. FastPix Data (and any customer listener) sees an ordinary seek and
// buffering, which is what actually happened. ratechange events caused by the
// hold are not forwarded from <fastpix-player> (see shouldForwardRateChange).
//
// Stall hold: the same freeze when playback runs out of video. Audio and video
// segments don't end at the same time (audio is often 0.2-1.3 s longer), so at
// an underrun the clock and the sound ran on over a frozen picture. Holding
// just before the shared buffer ends stops both together, and both resume
// together.
//
// Under MSE `video.buffered` is the intersection of the audio and video
// SourceBuffers, so "buffered at the target" means both tracks have it.

/** Seconds of audio+video needed past the target before resuming. */
const READY_AHEAD_S = 0.5;
/** A seek target with more than this buffered plays at once, without a hold. */
const MIN_PLAYABLE_S = 0.1;
/**
 * Segments often start a few ms after their nominal time. A seek that lands in
 * that sliver still plays, so it counts as buffered; otherwise the hold would
 * freeze fully downloaded video until MAX_HOLD_MS.
 */
const START_TOLERANCE_S = 0.1;
/** How often to re-check readiness while held. */
const POLL_MS = 100;
/** Stop holding after this long and let the browser stall/resume normally. */
const MAX_HOLD_MS = 10000;
/** Hold when this little shared audio+video is left (seconds of playback). */
const STALL_HOLD_AT_S = 0.08;
/** timeupdate fires every ~250 ms; below this, time the hold precisely. */
const STALL_WATCH_S = 0.6;
/** Audio and video may end this far apart at the end of the stream. */
const END_TOLERANCE_S = 0.5;

interface SeekHoldState {
  poll: ReturnType<typeof setInterval>;
  timeout: ReturnType<typeof setTimeout>;
  /** Rate to restore; updated if the viewer picks a speed during the hold. */
  savedRate: number;
  /** Began because the buffer ran out, not because of a seek. */
  stall: boolean;
  /** The browser already sent its own `playing` during the hold. */
  sawPlaying: boolean;
}

function bufferedAhead(video: HTMLVideoElement, time: number): number {
  const ranges = video.buffered;
  let ahead = 0;
  for (let i = 0; i < ranges.length; i++) {
    if (time >= ranges.start(i) - START_TOLERANCE_S && time < ranges.end(i)) {
      ahead = Math.max(ahead, ranges.end(i) - time);
    }
  }
  return ahead;
}

/**
 * End of the buffered range `time` sits in, or `time` itself when it isn't
 * buffered. After seeking around there can be several ranges with gaps; the
 * end of the last one would show those gaps as buffered.
 */
function bufferedEndAt(video: HTMLVideoElement, time: number): number {
  return time + bufferedAhead(video, time);
}

/**
 * True when `time` sits inside any buffered range, with at least a moment of
 * media to play. Checking only the end of the last range would treat gaps as
 * buffered.
 */
function isTimeBuffered(video: HTMLVideoElement, time: number): boolean {
  return bufferedAhead(video, time) > MIN_PLAYABLE_S;
}

function requiredAhead(video: HTMLVideoElement, time: number): number {
  const duration = video.duration;
  // Near the end there may be less than READY_AHEAD_S left to buffer.
  if (!Number.isFinite(duration)) return READY_AHEAD_S;
  return Math.max(0, Math.min(READY_AHEAD_S, duration - time - 0.05));
}

function hasMediaAt(video: HTMLVideoElement, time: number): boolean {
  const need = requiredAhead(video, time);
  return need === 0 || bufferedAhead(video, time) >= need;
}

function isReadyToResume(video: HTMLVideoElement): boolean {
  return (
    !video.seeking &&
    video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA &&
    hasMediaAt(video, video.currentTime)
  );
}

/**
 * Media buffered beyond the current range: a gap, not an underrun. hls.js
 * skips gaps itself, but not at rate 0, so a stall hold must stay out of it.
 */
function hasLaterRange(video: HTMLVideoElement): boolean {
  const { buffered, currentTime } = video;
  return (
    buffered.length > 0 && buffered.start(buffered.length - 1) > currentTime
  );
}

/** Sets the element's rate without the change reaching customer listeners. */
function setRateSilently(context: any, rate: number): void {
  if (context.video.playbackRate === rate) return;
  context.__fpSilentRateChanges = (context.__fpSilentRateChanges ?? 0) + 1;
  context.video.playbackRate = rate;
}

function releaseSeekHold(context: any): void {
  const hold: SeekHoldState | null = context.__fpSeekHold;
  if (!hold) return;
  clearInterval(hold.poll);
  clearTimeout(hold.timeout);
  context.__fpSeekHold = null;
  setRateSilently(context, hold.savedRate);
  const video: HTMLVideoElement = context.video;
  if (!video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
    // `playing` may already have fired while frozen (its loader hide is
    // skipped during a hold), so take the loader down here.
    hideLoaderWhenFramesMove(context);
    // Pairs with the `waiting` sent by beginStallHold.
    if (hold.stall && !hold.sawPlaying)
      video.dispatchEvent(new Event("playing"));
  }
  // Otherwise (timeout, no data yet) the browser fires waiting/playing as
  // usual and those handlers own the loader.
}

function beginSeekHold(context: any, stall = false): void {
  const video: HTMLVideoElement = context.video;
  context.__fpSeekHold = {
    poll: setInterval(() => {
      const gapAhead = context.__fpSeekHold?.stall && hasLaterRange(video);
      if (isReadyToResume(video) || gapAhead) releaseSeekHold(context);
    }, POLL_MS),
    timeout: setTimeout(() => {
      // Let the browser stall normally; don't hold again for this underrun.
      context.__fpStallHoldSpent = true;
      releaseSeekHold(context);
    }, MAX_HOLD_MS),
    savedRate: video.playbackRate || context.defaultPlaybackRate || 1,
    stall,
    sawPlaying: false,
  } satisfies SeekHoldState;
  setRateSilently(context, 0);
}

/** Freezes audio and picture together when the shared buffer is about to end. */
function watchForUnderrun(context: any): void {
  const video: HTMLVideoElement = context.video;
  clearTimeout(context.__fpStallWatchTimer);
  if (
    isSeekHoldActive(context) ||
    video.paused ||
    video.ended ||
    video.seeking ||
    // Nobody sees the picture in a background tab; let the sound run.
    document.hidden ||
    // Only hls.js playback has separate audio and video buffers.
    context.hls?.media !== video ||
    context.resolutionSwitching ||
    context.__fpAudioSwitchHoldActive ||
    isChromecastConnected()
  ) {
    return;
  }

  const time = video.currentTime;
  const ahead = bufferedAhead(video, time);
  if (ahead >= READY_AHEAD_S) context.__fpStallHoldSpent = false;
  const rate = video.playbackRate || 1;
  if (ahead > STALL_WATCH_S * rate || context.__fpStallHoldSpent) return;
  if (time + ahead >= video.duration - END_TOLERANCE_S) return;
  if (hasLaterRange(video)) return;

  const wait = ahead / rate - STALL_HOLD_AT_S;
  if (wait > 0.01) {
    context.__fpStallWatchTimer = setTimeout(
      () => watchForUnderrun(context),
      wait * 1000
    );
    return;
  }
  beginSeekHold(context, true);
  // At rate 0 the browser may never report the stall itself. Report it, so
  // the loader, analytics and customer listeners see normal buffering.
  video.dispatchEvent(new Event("waiting"));
}

function isSeekHoldActive(context: any): boolean {
  return !!context.__fpSeekHold;
}

/** The rate the viewer chose: the real one, or the one held aside. */
function getEffectivePlaybackRate(context: any): number {
  const hold: SeekHoldState | null = context.__fpSeekHold;
  return hold ? hold.savedRate : context.video.playbackRate;
}

/** Use for every viewer/API speed change so a hold doesn't swallow it. */
function setEffectivePlaybackRate(context: any, rate: number): void {
  const hold: SeekHoldState | null = context.__fpSeekHold;
  if (hold) hold.savedRate = rate;
  else context.video.playbackRate = rate;
}

/** False for ratechange events the hold caused; those stay internal. */
function shouldForwardRateChange(context: any): boolean {
  if (context.__fpSilentRateChanges > 0) {
    context.__fpSilentRateChanges--;
    return false;
  }
  return true;
}

function installSeekHold(context: any): void {
  const video: HTMLVideoElement = context.video;

  video.addEventListener("seeking", () => {
    // Quality and audio-track switches seek internally and run their own
    // pause/resume; don't interfere with them.
    if (context.resolutionSwitching || context.__fpAudioSwitchHoldActive) {
      return;
    }
    if (isChromecastConnected()) return;
    // A paused video that seeks has nothing to keep in sync.
    if (video.paused) return;

    const held = isSeekHoldActive(context);
    // From here on it is an ordinary seek hold.
    if (held) context.__fpSeekHold.stall = false;
    const { currentTime } = video;
    if (isTimeBuffered(video, currentTime) || hasMediaAt(video, currentTime)) {
      // Target already buffered (or a new seek during a hold landed in
      // buffered media): no wait needed.
      if (held) releaseSeekHold(context);
      return;
    }

    context.awaitingPlayback = true;
    showLoaderForSeek(context);
    if (!held) beginSeekHold(context);
  });

  video.addEventListener("timeupdate", () => watchForUnderrun(context));

  video.addEventListener("playing", () => {
    if (context.__fpSeekHold) context.__fpSeekHold.sawPlaying = true;
  });

  // Viewer or API paused during the hold: it's a real pause. Restore the rate
  // and let the normal pause handling run.
  video.addEventListener("pause", () => releaseSeekHold(context));
  // New source: whatever we were waiting for is gone.
  video.addEventListener("emptied", () => {
    clearTimeout(context.__fpStallWatchTimer);
    context.__fpStallHoldSpent = false;
    releaseSeekHold(context);
  });
}

export {
  bufferedEndAt,
  hasMediaAt,
  installSeekHold,
  isSeekHoldActive,
  isTimeBuffered,
  getEffectivePlaybackRate,
  setEffectivePlaybackRate,
  shouldForwardRateChange,
};

import { getHlsConstructor, runAfterNextPaint } from "./HlsManager";
import {
  initializeControlsAfterPlayClick,
  toggleVideoPlayback,
} from "./ToggleController";

import { PauseIcon, PlayIcon } from "../icons/PlayPauseIcon/index";
import {
  activeChapter,
  ensureChaptersLoaded,
  updateChapterMarkers,
} from "./ChaptersHandlers";
import {
  hideLoader,
  hideLoaderWhenIdle,
  hideLoaderWhenFramesMove,
  showLoaderAfterDelay,
  showLoaderForSeek,
  hideMenus,
  showLoader,
} from "./DomVisibilityManager";

/** Grace before showing the loader for a stall in the middle of playback. */
const STALL_LOADER_GRACE_MS = 400;
/**
 * A seek into buffered media must not show the loader: only the decoder is
 * working. This is just a safety net so a stuck decoder isn't a silent freeze.
 */
const BUFFERED_SEEK_LOADER_MS = 3000;
import {
  adjustCurrentTimeBy,
  isChromeBrowser,
  updateTimeDisplay,
  isDurationAvailable,
} from "./index";
import { resizeVideoWidth } from "./ResizeVideo";
import {
  disableAllSubtitles,
  changeSubtitleTrack,
  initializeSubtitles,
  preloadSubtitles,
} from "./SubtitleHandler";
import {
  updateVolumeButtonIcon,
  updateVolumeButtonIconiOS,
  updateVolumeControlBackground,
} from "./VolumeController";
import {
  controlCastMedia,
  getCurrentTime,
  isChromecastConnected,
  onVolumeChangeDuringCasting,
  seekChromecastProgressbar,
  syncVolumeWithChromecast,
} from "./CastHandler";
import { hideError } from "./ErrorElement";
import { cleanupOverlayAndControls } from "./ShoppableVideo";
import {
  bufferedEndAt,
  hasMediaAt,
  installSeekHold,
  isSeekHoldActive,
  isTimeBuffered,
  setEffectivePlaybackRate,
} from "./SeekHold";

// Returns the track currently marked as active, or null when none/invalid.
function findCurrentTrack(tracks: any): any {
  return Array.isArray(tracks)
    ? (tracks.find((t: any) => t?.isCurrent) ?? null)
    : null;
}

// On non-Chrome browsers the Cast button is unsupported; drop it if present.
function removeCastButtonIfNonChrome(context: any): void {
  if (isChromeBrowser()) return;
  if (
    context.castButton &&
    context.bottomRightDiv &&
    context.castButton.parentElement === context.bottomRightDiv
  ) {
    context.castButton.remove();
  }
}

// Find a subtitle/caption track whose label matches `key` (already lower-cased).
function findSubtitleIndexByLabel(tracksArray: any[], key: string): number {
  return tracksArray.findIndex((t: any) => {
    if (!t) return false;
    if (t.kind !== "subtitles" && t.kind !== "captions") return false;
    return (t.label || "").toString().trim().toLowerCase() === key;
  });
}

// Apply the initial subtitle selection on loadedmetadata: honor
// disable-hidden-captions, then the default-subtitle-track attribute (by NAME),
// otherwise fall back to the standard initialization. No change event is emitted
// since this is an automatic setup path.
function applyDefaultSubtitleSelection(context: any, tracksArray: any[]): void {
  if (context.hasAttribute("disable-hidden-captions")) {
    disableAllSubtitles(context, { emitEvent: false });
    return;
  }
  if (!context.isOnline) return;

  const defaultSubtitleName = context.getAttribute?.("default-subtitle-track");
  if (typeof defaultSubtitleName !== "string" || !defaultSubtitleName.trim()) {
    initializeSubtitles(context, tracksArray);
    return;
  }

  const key = defaultSubtitleName.trim().toLowerCase();
  const indexToShow = findSubtitleIndexByLabel(tracksArray, key);
  if (indexToShow === -1) {
    initializeSubtitles(context, tracksArray);
    return;
  }

  changeSubtitleTrack(context, indexToShow, { emitEvent: false });
  try {
    const lang = tracksArray[indexToShow]?.language;
    if (lang) localStorage.setItem("subtitleLang", lang);
  } catch {}
}

// Once subtitle tracks have attached (they can arrive after MANIFEST_PARSED),
// emit a corrected fastpixtracksready snapshot exactly once.
function emitTracksReadyIfSubtitlesAppeared(context: any): void {
  try {
    const player: any = context;
    if (typeof player.getSubtitleTracks !== "function") return;
    const subs = player.getSubtitleTracks();
    const count = Array.isArray(subs) ? subs.length : 0;
    const prev =
      typeof player._lastTracksReadySubtitleCount === "number"
        ? player._lastTracksReadySubtitleCount
        : 0;
    player._lastTracksReadySubtitleCount = count;
    if (count > 0 && prev === 0 && typeof player.dispatchEvent === "function") {
      const aud =
        typeof player.getAudioTracks === "function"
          ? player.getAudioTracks()
          : [];
      player.dispatchEvent(
        new CustomEvent("fastpixtracksready", {
          detail: {
            audioTracks: aud,
            subtitleTracks: subs,
            currentAudioId:
              typeof player.currentAudioTrackId === "number"
                ? player.currentAudioTrackId
                : null,
            currentSubtitleId:
              typeof player.currentSubtitleTrackId === "number"
                ? player.currentSubtitleTrackId
                : null,
            currentAudioTrackLoaded: findCurrentTrack(aud),
            currentSubtitleLoaded: findCurrentTrack(subs),
          },
        })
      );
    }
  } catch {}
}

function scheduleTracksReadySnapshot(context: any): void {
  try {
    setTimeout(() => {
      requestAnimationFrame(() => emitTracksReadyIfSubtitlesAppeared(context));
    }, 0);
  } catch {}
}

// Toggle the Skip Intro button within its configured [start, end] window.
function updateSkipIntroVisibility(context: any, currentTime: number): void {
  if (
    context.skipIntroButton &&
    context.skipIntroStart != null &&
    context.skipIntroEnd != null
  ) {
    if (
      Number.isFinite(context.skipIntroStart) &&
      Number.isFinite(context.skipIntroEnd) &&
      currentTime >= context.skipIntroStart &&
      currentTime <= context.skipIntroEnd
    ) {
      context.skipIntroButton.style.display = "block";
    } else {
      context.skipIntroButton.style.display = "none";
    }
  } else if (context.skipIntroButton) {
    context.skipIntroButton.style.display = "none";
  }
}

// Toggle the Next Episode button from its configured time until the end,
// provided another playlist item exists.
function updateNextEpisodeVisibility(context: any, currentTime: number): void {
  if (
    context.nextEpisodeButton &&
    context.nextEpisodeOverlayStart != null &&
    Number.isFinite(context.nextEpisodeOverlayStart)
  ) {
    const hasNext =
      Array.isArray(context.playlist) &&
      context.currentIndex < (context.playlist?.length ?? 0) - 1;
    if (hasNext && currentTime >= context.nextEpisodeOverlayStart) {
      context.nextEpisodeButton.style.display = "block";
    } else {
      context.nextEpisodeButton.style.display = "none";
    }
  } else if (context.nextEpisodeButton) {
    context.nextEpisodeButton.style.display = "none";
  }
}

// connectedCallback
const videoListeners = (context: any) => {
  if (context) {
    context.isWaitingForKey = false;
    installSeekHold(context);
    context.video.addEventListener("loadedmetadata", () => {
      removeCastButtonIfNonChrome(context);
      preloadSubtitles(context);
      const tracksArray = Array.from(context.video.textTracks);
      applyDefaultSubtitleSelection(context, tracksArray);
      scheduleTracksReadySnapshot(context);
    });

    // Instead of setTimeout, rely on actual loading:
    context.video.addEventListener("loadedmetadata", () => {
      // Pin the video's own shape (see the video rule in InnerHtml.ts).
      const { videoWidth, videoHeight } = context.video;
      if (videoWidth > 0 && videoHeight > 0) {
        context.video.style.setProperty(
          "--fp-media-aspect",
          `${videoWidth} / ${videoHeight}`
        );
      }
      context.dispatchEvent(new Event("loadedmetadata"));
    });

    // The player mutes by setting `muted` and also volume 0. Something outside
    // the player's own controls (the picture-in-picture window's mute button,
    // media keys) only flips `muted`, so an unmute from there left the volume
    // at 0: still silent, and shown as muted in both places.
    let wasMuted = !!context.video.muted;
    context.video.addEventListener("volumechange", () => {
      context.volumeControl.value = context.video.volume;

      const isMuted = context.video.muted;

      if (isMuted) {
        context.video.volume = 0;
        context.volumeControl.value = "0";
      } else if (wasMuted && context.video.volume === 0) {
        // Unmuted from outside: restore the volume as the player's own unmute
        // button does. (Its click sets the volume before this event runs.)
        context.video.volume = 1;
        context.volumeControl.value = "1";
        if (!context.hasAttribute("no-volume-pref")) {
          localStorage.setItem("savedVolume", "1");
        }
      }
      wasMuted = isMuted;
      const volume = context.video.volume;

      updateVolumeButtonIcon(context);
      updateVolumeControlBackground(context);
      updateVolumeButtonIconiOS(context);
      localStorage.setItem("media-volume", String(context.video.volume));
      syncVolumeWithChromecast(volume, isMuted); // ✅ Ensure mute is also synced

      // Sync volume with Chromecast if connected
      if (isChromecastConnected()) {
        onVolumeChangeDuringCasting(volume);
      }
    });

    context.addEventListener("playbackidchange", (e: Event) => {
      // If PiP is active, mark intent to re-enter after the new source is ready
      try {
        if ((document as any).pictureInPictureElement) {
          context._reenterPiPOnReady = true;
          (document as any).exitPictureInPicture?.();
        }
      } catch {}

      // Hide controls while loading next
      context.controlsContainer.style.setProperty("--controls", "none");

      // Note: Avoid destroying or altering controls here to prevent interrupting in-flight loads
      const customEvent = e as CustomEvent;
      const newPlaybackId = customEvent.detail.playbackId;

      // Remove previous selection
      context.playlistPanel
        ?.querySelectorAll(".playlist-item.selected")
        .forEach((el: any) => el.classList.remove("selected"));

      // Add new selection
      const newSelected = context.playlistPanel?.querySelector(
        `[data-playback-id="${newPlaybackId}"]`
      );
      if (newSelected) {
        newSelected.classList.add("selected");
        newSelected.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });

    context.video.addEventListener("pause", () => {
      // Nobody is waiting on playback any more; data events may hide the loader.
      context.awaitingPlayback = false;
      if (isChromecastConnected()) {
        controlCastMedia("pause", context);
      } else if (!context.__fpAudioSwitchHoldActive) {
        // HLS alt→main hold: programmatic pause to freeze playhead; keep pause icon until real resume
        context.playPauseButton.innerHTML = PlayIcon;
        context.wasManuallyPaused = true;
      }
      // Always allow user to click play/pause while paused (e.g., during hotspot wait)
      context.playPauseButton.disabled = false;
    });

    context.video.addEventListener("play", () => {
      if (isChromecastConnected()) {
        controlCastMedia("play", context);
      } else {
        context.playPauseButton.innerHTML = PauseIcon;
        context.wasManuallyPaused = false;
      }

      // Remove any visible hotspots on play and clear pending hotspot timers
      const hotspots = context.wrapper?.querySelectorAll(".hotspot");
      if (hotspots && hotspots.length > 0) {
        hotspots.forEach((el: any) => el.remove());
        context.isHotspotVisible = false;
      }
      if (context.hotspotPauseTimeout) {
        clearTimeout(context.hotspotPauseTimeout);
        context.hotspotPauseTimeout = null;
      }
    });

    context.video.addEventListener("waiting", () => {
      context.isLoading = true;
      context.isBuffering = true;
      context.awaitingPlayback = true;
      // Mid-playback stalls are often a few hundred ms (live, low latency):
      // flashing the spinner for those reads as a glitch. Give them a short
      // grace, and seeks their own; only the start of playback shows it at once.
      const v = context.video;
      // A seek into buffered media fires `waiting` too, while the decoder
      // catches up.
      if (v.seeking && hasMediaAt(v, v.currentTime)) {
        showLoaderAfterDelay(context, BUFFERED_SEEK_LOADER_MS);
      } else if (v.seeking && v.played.length > 0) {
        showLoaderForSeek(context);
      } else if (v.played.length > 0) {
        showLoaderAfterDelay(context, STALL_LOADER_GRACE_MS);
      } else {
        showLoader(context);
      }
      // Do NOT disable play/pause button; allow user to interrupt buffering/hotspot waits
      context.playPauseButton.disabled = false;
    });

    context.video.addEventListener("loadstart", () => {
      const autoplayEnabled =
        context.hasAttribute("autoplay-shorts") ||
        context.hasAttribute("auto-play") ||
        context.hasAttribute("loop-next");

      if (autoplayEnabled) {
        // Ensure video is not muted for auto-play
        context.video.muted = false;
        context.video.volume = 1;

        // Hide initial play button during loadstart when auto-play is enabled
        context.controlsContainer.style.setProperty(
          "--initial-play-button",
          "none"
        );
        // Loader already shown once in player setupStream for smooth single show
      }
    });

    context.video.addEventListener("emptied", () => {
      const autoplayEnabled =
        context.hasAttribute("autoplay-shorts") ||
        context.hasAttribute("auto-play") ||
        context.hasAttribute("loop-next");

      if (autoplayEnabled) {
        showLoader(context);
      }
    });

    context.video.addEventListener("playing", () => {
      context.isBuffering = false;
      if (context.isError) {
        hideError(context);
      }
      // During a seek hold `playing` can fire while the clock is still frozen
      // at rate 0; the hold takes the loader down when it restores the rate.
      if (!isSeekHoldActive(context)) {
        // Hide once frames actually move, not at `playing` (see
        // hideLoaderWhenFramesMove): avoids a frozen frame with no loader.
        if (isDurationAvailable(context)) hideLoaderWhenFramesMove(context);
        else context.awaitingPlayback = false;
      }

      cleanupOverlayAndControls(context);

      context.playPauseButton.disabled = false;

      if (context.pauseAfterLoading && !context.resolutionSwitching) {
        context.video.pause();
        context.pauseAfterLoading = false;
      }

      // Safari should behave the same as other browsers for autoplay
      // Removed Safari-specific pause logic to ensure consistent behavior
    });

    context.video.addEventListener("canplay", () => {
      context.isBuffering = false;
      context.isLoading = false;
      const autoplay =
        context.hasAttribute("auto-play") ||
        context.hasAttribute("autoplay-shorts") ||
        context.hasAttribute("loop-next");
      if (!autoplay && isDurationAvailable(context)) {
        setTimeout(() => hideLoaderWhenIdle(context), 10);
      }
    });

    context.video.addEventListener("canplaythrough", () => {
      context.isBuffering = false;
      context.isLoading = false;
      const autoplay =
        context.hasAttribute("auto-play") ||
        context.hasAttribute("autoplay-shorts") ||
        context.hasAttribute("loop-next");
      if (!autoplay && isDurationAvailable(context)) {
        setTimeout(() => hideLoaderWhenIdle(context), 10);
      }
    });

    context.video.addEventListener("durationchange", () => {
      const autoplay =
        context.hasAttribute("auto-play") ||
        context.hasAttribute("autoplay-shorts") ||
        context.hasAttribute("loop-next");
      if (!autoplay && isDurationAvailable(context))
        hideLoaderWhenIdle(context);
    });

    context.video.addEventListener("loadedmetadata", () => {
      updateTimeDisplay(context);
      // timeupdate is handled below (single listener); do not register `updateTimeDisplay(context)` — that passes `undefined` as handler.

      if (context.hasAutoPlayAttribute === true) {
        // Check if auto-play or loop-next attribute is specifically set (not just autoplay-shorts)
        const hasAutoPlayAttribute = context.hasAttribute("auto-play");
        const hasAutoplayNextAttribute = context.hasAttribute("loop-next");

        // Ensure inline muted autoplay compatibility on Safari/iOS
        context.video.setAttribute("playsinline", "");
        context.video.setAttribute("webkit-playsinline", "");
        context.video.playsInline = true;
        context.video.autoplay = true;

        // Only mute for autoplay-shorts, not for auto-play or loop-next attributes
        if (!hasAutoPlayAttribute && !hasAutoplayNextAttribute) {
          context.video.muted = true;
          context.video.volume = 0;
        } else {
          // For auto-play or loop-next attributes, ensure video is not muted
          context.video.muted = false;
          context.video.volume = 1;
        }

        toggleVideoPlayback(
          context,
          context.playbackId,
          context.thumbnailUrlFinal,
          context.streamType
        );
        context.volumeControl.value = context.video.volume;
        updateVolumeControlBackground(context);
        updateVolumeButtonIcon(context);
        localStorage.setItem("savedVolume", context.volumeControl.value);
        localStorage.setItem("savedVolumeIcon", context.volumeButton.innerHTML);
      }

      if (context.mutedAttribute === true) {
        context.video.muted = true;
        context.video.volume = 0;
        context.volumeControl.value = context.video.volume;
        updateVolumeControlBackground(context);
        updateVolumeButtonIcon(context);
        localStorage.setItem("savedVolume", context.volumeControl.value);
        localStorage.setItem("savedVolumeIcon", context.volumeButton.innerHTML);
      } else {
        localStorage.removeItem("muted");
        const savedVolume = localStorage.getItem("savedVolume");

        if (savedVolume !== null) {
          context.video.volume = Number.parseFloat(savedVolume);
          context.volumeControl.value = context.video.volume;
          updateVolumeControlBackground(context);
          updateVolumeButtonIcon(context);
        }
        const savedVolumeIcon = localStorage.getItem("savedVolumeIcon");

        if (savedVolumeIcon !== null) {
          context.volumeButton.innerHTML = savedVolumeIcon;
        }
      }
    });

    // ── RAF-based progress bar paint (60 fps, silky smooth) ──────────────
    // Only the visual bar fill runs on every frame.
    // timeupdate still owns slower-changing UI: time display, chapters,
    // skip-intro / next-episode buttons.
    // Fill stops are plain percentages of the track, so the bar is empty at
    // the start and full at the end. The native range thumb (12px) travels
    // from 6px to (100% - 6px), so the fill's edge is up to 6px from the
    // thumb's centre, which the thumb always covers when it is shown (hover).
    // Ending the fill at the thumb's centre instead left the last 6px of a
    // finished or fully buffered video in the unfilled colour, and a 6px
    // filled stub at the start.
    const atThumb = (pct: number) => `${Math.max(0, Math.min(pct, 100))}%`;

    // Buffered-but-unplayed span: --progress-bar-buffered (defaults to the primary colour).
    const getBufferedColor = () =>
      getComputedStyle(context)
        .getPropertyValue("--progress-bar-buffered")
        .trim() ||
      context.primaryColor ||
      "#F5F5F5";

    const getTrackUnfilledColor = () =>
      getComputedStyle(context)
        .getPropertyValue("--progress-bar-track-unfilled")
        .trim() || "rgba(255,255,255,0.14)";

    function paintProgressBar() {
      const vid = context.video;
      const duration = vid.duration;
      if (!duration || !Number.isFinite(duration)) return;

      const currentTime = getCurrentTime(context);
      const bufferEnd = bufferedEndAt(vid, currentTime);
      const seekedPct = Math.min((currentTime / duration) * 100, 100);
      const bufferedPct = Math.min((bufferEnd / duration) * 100, 100);
      const trackUnfilled = getTrackUnfilledColor();

      context.progressBar.style.background =
        `linear-gradient(to right, ` +
        `${context.accentColor} 0%, ${context.accentColor} ${atThumb(seekedPct)}, ` +
        `${getBufferedColor()} ${atThumb(seekedPct)}, ${getBufferedColor()} ${atThumb(bufferedPct)}, ` +
        `${trackUnfilled} ${atThumb(bufferedPct)}, ${trackUnfilled} 100%)`;

      context.progressBar.value = seekedPct;
      context.progressBar.style.setProperty(
        "--progressBar-thumb-position",
        `${seekedPct}%`
      );
    }

    let _rafId: number | null = null;

    function startProgressRAF() {
      if (_rafId !== null) return;
      function loop() {
        paintProgressBar();
        _rafId = requestAnimationFrame(loop);
      }
      _rafId = requestAnimationFrame(loop);
    }

    function stopProgressRAF() {
      if (_rafId !== null) {
        cancelAnimationFrame(_rafId);
        _rafId = null;
      }
      // Snap to the exact current position once more so the bar doesn't freeze mid-frame
      paintProgressBar();
    }

    context.video.addEventListener("play", startProgressRAF);
    context.video.addEventListener("playing", startProgressRAF);
    context.video.addEventListener("pause", stopProgressRAF);
    context.video.addEventListener("ended", stopProgressRAF);
    context.video.addEventListener("seeking", paintProgressBar);
    context.video.addEventListener("seeked", paintProgressBar);

    // ── timeupdate — everything except the bar fill ───────────────────────
    // Coalesce to one rAF per tick so DevTools does not flag long `timeupdate` tasks
    // (Cast synthetic timeupdate + DOM updates can exceed ~50ms otherwise).
    let timeupdateRafId: number | null = null;
    context.video.addEventListener("timeupdate", () => {
      if (timeupdateRafId !== null) return;
      timeupdateRafId = requestAnimationFrame(() => {
        timeupdateRafId = null;
        if (
          !context.video.paused &&
          !context.video.seeking &&
          !isSeekHoldActive(context) &&
          // Not HAVE_CURRENT_DATA: a last timeupdate arrives right after
          // `waiting`, and hiding the loader then left the whole stall
          // looking like a frozen player.
          context.video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA &&
          isDurationAvailable(context)
        ) {
          hideLoader(context);
        }

        const currentTime = getCurrentTime(context);
        updateSkipIntroVisibility(context, currentTime);
        updateNextEpisodeVisibility(context, currentTime);

        updateTimeDisplay(context);
        // While casting, the local video is paused, so the rAF loop that
        // paints the bar is stopped; follow the TV's position from here.
        if (isChromecastConnected()) paintProgressBar();
        activeChapter(context);
      });
    });

    // seeked bar paint is handled by the RAF seeked listener above

    // "progress" fires when new data is buffered — repaint so the buffer
    // indicator updates even when the video is paused.
    context.video.addEventListener("progress", paintProgressBar);

    context.video.addEventListener("ended", () => {
      context.awaitingPlayback = false;
      if (context.hasAttribute("loop")) {
        context.videoEnded = false;
        return;
      }
      context.videoEnded = true;
      context.liveStreamDisplay.addEventListener("click", () => {
        context.video.play();
        context.videoEnded = false;
      });

      if (context.loopPlaylistTillEnd) {
        context.next();
        context.videoEnded = false;
      }
    });

    // Listen for progressbar input changes

    context.progressBar.addEventListener("keydown", (event: KeyboardEvent) => {
      if (shouldDisableKeyboardControls(context)) return;

      switch (event.code) {
        case "ArrowLeft":
        case "ArrowRight":
          handleSeek(event.code, context);
          break;
        case "ArrowUp":
        case "ArrowDown":
          handleVolume(event.code, context);
          break;
      }
    });

    function shouldDisableKeyboardControls(context: HTMLElement): boolean {
      return (
        context.hasAttribute("disable-keyboard-controls") &&
        context.getAttribute("disable-keyboard-controls") !== "false"
      );
    }

    function handleSeek(code: string, context: HTMLElement) {
      const seekOffset =
        code === "ArrowRight"
          ? getSeekOffset(context, "forward-seek-offset", 10)
          : -getSeekOffset(context, "backward-seek-offset", 10);

      adjustCurrentTimeBy(context, seekOffset);
    }

    function getSeekOffset(
      context: HTMLElement,
      attr: string,
      defaultValue: number
    ): number {
      return context.hasAttribute(attr)
        ? Number.parseInt(context.getAttribute(attr)!) || defaultValue
        : defaultValue;
    }

    function handleVolume(code: string, context: any) {
      const volumeStep = 0.1;
      const newVolume =
        code === "ArrowUp"
          ? Math.min(1, context.video.volume + volumeStep)
          : Math.max(0, context.video.volume - volumeStep);

      updateVolume(context, newVolume);
    }

    function updateVolume(context: any, newVolume: number) {
      context.video.volume = newVolume;
      if (context.video.muted && newVolume > 0) {
        context.video.muted = false;
      }

      if (!context.hasAttribute("no-volume-pref")) {
        localStorage.setItem("savedVolume", newVolume.toString());
      }

      context.volumeControl.value = newVolume;
      updateVolumeControlBackground(context);
      updateVolumeButtonIcon(context);
    }

    function updateProgressBarBackground(
      context: any,
      seekedPercentage: number,
      bufferedPercentage: number
    ) {
      const trackUnfilled = getTrackUnfilledColor();
      context.progressBar.style.background = `linear-gradient(to right, ${context.accentColor} 0%, ${context.accentColor} ${atThumb(seekedPercentage)}, ${getBufferedColor()} ${atThumb(seekedPercentage)}, ${getBufferedColor()} ${atThumb(bufferedPercentage)}, ${trackUnfilled} ${atThumb(bufferedPercentage)}, ${trackUnfilled} 100%)`;
      context.progressBar.style.setProperty(
        "--progressBar-thumb-position",
        `${seekedPercentage}%`
      );
    }

    function handleChromecastSeek(seekTime: number) {
      if (isChromecastConnected()) {
        seekChromecastProgressbar(seekTime);
      }
    }

    // hls.js handles seeks on its own: it keeps what is already buffered and
    // fetches from the new position. Do not flush and do not call play(): a
    // flush from the seek target to Infinity throws away the frames about to
    // play (and removes video before audio, so audio runs on alone for a
    // moment), and play() mid-seek only races the seek. A playing element
    // keeps playing across a currentTime change.
    function handleLocalVideoSeek(context: any, seekTime: number) {
      if (!Number.isFinite(seekTime)) {
        console.error("Seek time is not finite, skipping currentTime update.");
        return;
      }
      if (isTimeBuffered(context.video, seekTime)) {
        hideLoader(context);
      } else {
        // Keep the loader up until `playing`, not until the first fragment
        // lands (one fragment is rarely enough to resume).
        context.awaitingPlayback = !context.video.paused;
        showLoaderForSeek(context);
      }
      context.video.currentTime = seekTime;
    }

    context.progressBar.addEventListener("input", () => {
      const duration = context.video.duration;
      if (!Number.isFinite(duration)) {
        console.error("Video duration is not finite, cannot seek.");
        return;
      }

      const seekedPercentage = context.progressBar.value;
      const seekTime = (seekedPercentage / 100) * duration;
      const bufferEnd = bufferedEndAt(context.video, seekTime);
      const bufferedPercentage = (bufferEnd / duration) * 100;

      // Update progress bar background
      updateProgressBarBackground(
        context,
        seekedPercentage,
        bufferedPercentage
      );

      // Handle Chromecast and local video seek logic
      handleChromecastSeek(seekTime);
      if (!isChromecastConnected()) {
        handleLocalVideoSeek(context, seekTime);
      }

      // Hide menus and active chapter
      hideMenus(context);
      if (context.chapters > 0) {
        updateChapterMarkers(context);
        activeChapter(context);
      }
    });

    // Click handler for Skip Intro button
    if (context.skipIntroButton) {
      context.skipIntroButton.addEventListener("click", () => {
        if (context.skipIntroEnd == null) return;
        const duration = context.video.duration;
        const target = Math.min(
          (Number(context.skipIntroEnd) || 0) + 1,
          Number.isFinite(duration)
            ? Math.max(0, duration - 0.1)
            : (Number(context.skipIntroEnd) || 0) + 1
        );

        handleChromecastSeek(target);
        if (!isChromecastConnected()) {
          handleLocalVideoSeek(context, target);
        }

        // Do not hide immediately; timeupdate will hide it after reaching end+1s
      });
    }

    context.volumeControl.addEventListener("input", () => {
      // Filled part in the shared soft control colour (see --fp-control-color).
      const primaryColor = "var(--fp-control-color)";
      const volume = context.volumeControl.value;
      const gradient = `linear-gradient(to right, ${primaryColor} 0%, ${primaryColor} ${(
        volume * 100
      ).toFixed(2)}%, rgba(255, 255, 255, 0.1) ${(volume * 100).toFixed(
        2
      )}%, rgba(255, 255, 255, 0.1) 100%)`;
      context.volumeControl.style.background = gradient;

      const noVolumePrefAttribute = context.hasAttribute("no-volume-pref");

      if (noVolumePrefAttribute) {
        localStorage.removeItem("savedVolumeIcon");
      } else {
        localStorage.setItem("savedVolumeIcon", context.volumeButton.innerHTML);
      }

      // Update video volume
      context.video.volume = volume;

      // Update mute state if volume is 0
      if (volume === "0") {
        context.video.muted = true;
      } else {
        context.video.muted = false;
      }

      // Update volume control
      context.volumeControl.value = volume;
      updateVolumeControlBackground(context);
      updateVolumeButtonIcon(context);

      syncVolumeWithChromecast(volume, context.video.muted);

      if (noVolumePrefAttribute) {
        localStorage.removeItem("savedVolumeIcon");
        localStorage.removeItem("savedVolume");
      } else {
        localStorage.setItem("savedVolumeIcon", context.volumeButton.innerHTML);
        localStorage.setItem("savedVolume", context.video.volume.toString());
      }

      hideMenus(context);
    });

    context.video.addEventListener("loadedmetadata", async () => {
      ensureChaptersLoaded(context);

      // Check if a saved volume exists in localStorage
      const savedVolume = localStorage.getItem("savedVolume");
      if (savedVolume !== null && !context.hasAttribute("no-volume-pref")) {
        const parsedVolume = Number.parseFloat(savedVolume);
        context.video.volume = parsedVolume; // Restore saved volume
        context.volumeControl.value = parsedVolume.toString();
        updateVolumeControlBackground(context); // Update UI background
        updateVolumeButtonIcon(context); // Update volume button icon
      } else {
        // If no saved volume, set to default
        context.video.volume = 1;
        context.volumeControl.value = "1";
        updateVolumeControlBackground(context); // Update UI background
        updateVolumeButtonIcon(context); // Update volume button icon
      }

      setEffectivePlaybackRate(context, context.defaultPlaybackRate);

      if (
        context.preloadAttribute === "auto" ||
        context.preloadAttribute === "none" ||
        context.preloadAttribute !== null
      ) {
        context.video.preload = context.preloadAttribute;
      } else {
        context.video.preload = "metadata";
      }

      if (context.crossoriginAttribute === null) {
        context.video.crossOrigin = "";
      } else {
        context.video.crossOrigin = context.crossoriginAttribute;
      }

      resizeVideoWidth(context);
    });
  }
};

function hideControlsShowLoader(context: any) {
  showLoader(context);
  context.controlsContainer.style.setProperty("--controls", "none");
}

function resumePlaybackOnLoadOnActiveSession(context: any) {
  if (localStorage.getItem("chromecastActive") === "true") {
    context.initialPlayClick = true;
    showLoader(context);
    context.controlsContainer.style.setProperty(
      "--initial-play-button",
      "none"
    );

    setTimeout(() => {
      runAfterNextPaint(() => {
        initializeControlsAfterPlayClick(context);

        const pausedFlag = localStorage.getItem("pausedOnCasting") === "true";
        context.pausedOnCasting = pausedFlag;

        if (context.pausedOnCasting) {
          controlCastMedia("pause", context);
        } else {
          controlCastMedia("play", context);
        }

        hideLoader(context);
      });
    }, 1200);
  }
}

export {
  videoListeners,
  resumePlaybackOnLoadOnActiveSession,
  hideControlsShowLoader,
};

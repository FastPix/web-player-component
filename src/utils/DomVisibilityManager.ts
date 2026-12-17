import { updateChapterMarkers } from "./ChaptersHandlers";
import { resizeVideoWidth } from "./ResizeVideo";
import { thumbnailSeeking } from "./thumbnailSeeking";

function updateControlsVisibility(context: any) {
  const controlsValue = getComputedStyle(context)
    .getPropertyValue("--controls")
    .trim();

  return controlsValue;
}

function hideAllControls(context: any) {
  context.controlsContainer.style.opacity = "0";
  if (context.playbackRateButton) {
    context.playbackRateButton.style.opacity = "0";
  }

  if (context.castButton) {
    context.castButton.style.opacity = "0";
  }

  if (context.playlistSlot) {
    context.playlistSlot.style.opacity = "0";
  }

  if (context.playbackRateDiv) {
    context.playbackRateDiv.style.opacity = "0";
  }
  context.volumeiOSButton.style.opacity = "0";
  context.resolutionMenuButton.style.opacity = "0";
  if (context.titleElement) {
    context.titleElement.style.opacity = "0";
  }

  if (context.subtitleContainer) {
    context.subtitleContainer.style.opacity = "0";
  }
}

function showAllControls(context: any) {
  context.controlsContainer.style.opacity = "1";
  if (context.subtitleContainer) {
    context.subtitleContainer.style.opacity = "1";
  }
}

function showInitControls(context: any) {
  if (context.controlsContainerValue !== "none") {
    context.controlsContainer.style.setProperty("--controls", "flex");
  }
}

function hideInitControls(context: any) {
  context.controlsContainer.style.setProperty("--controls", "none");
}

function showInitialControls(
  context: any,
  videoWidth: number,
  playbackId: string | null,
  thumbnailUrlFinal: string | null,
  streamType: string | null
) {
  // Check if the mobile control buttons block should be displayed
  if (context.controlsContainer.contains(context.mobileControlButtonsBlock)) {
    context.mobileControlButtonsBlock.style.display = "flex";
  }

  if (videoWidth >= 471) {
    context.playPauseButton.style.position = "absolute"; // Uncomment if needed
    context.playPauseButton.id = "playPauseAfterClickBreakPoint"; // Fix typo
  }

  // Update styles based on video width
  resizeVideoWidth(context);

  // Handle specific stream types
  if (streamType === "on-demand") {
    thumbnailSeeking(context, playbackId, thumbnailUrlFinal ?? "");
  }

  showInitControls(context);
  updateChapterMarkers(context);
}

function showbackDropColor(context: any) {
  context.videoOverLay.classList.add("overlay-show");
}

function hideMenus(context: any) {
  const menus: any[] = [
    context.playbackRateDiv,
    context.resolutionMenu,
    context.audioMenu,
    context.subtitleMenu,
    context.playlistPanel,
  ].filter(Boolean);

  let shouldHide = false;
  try {
    shouldHide = menus.some((m) => m?.style?.display !== "none");
  } catch {}

  if (shouldHide) {
    menus.forEach((m) => {
      try {
        if (m?.style) m.style.display = "none";
      } catch {}
    });
  }

  // Close playlist panel if open (same smooth transition used elsewhere)
  try {
    if (context.playlistPanel?.classList?.contains("open")) {
      context.playlistPanel.classList.remove("open");
      context.playlistPanel.classList.add("closing");
      setTimeout(() => {
        try {
          context.playlistPanel?.classList?.remove("closing");
          if (context.playlistPanel?.style)
            context.playlistPanel.style.display = "none";
        } catch {}
      }, 500);
    }
  } catch {}
}

function hidebackDropColor(context: any) {
  context.videoOverLay.classList.remove("overlay-show");
}

// Show the loader only if the wait outlasts delayMs, so a quick operation
// (e.g. a quality switch that is ready almost at once) doesn't flash it.
// hideLoader cancels a pending show; a second call doesn't restart the wait,
// but can shorten it.
function showLoaderAfterDelay(context: any, delayMs = 1000) {
  const dueAt = performance.now() + delayMs;
  if (context.__fpLoaderDelayTimer) {
    if (context.__fpLoaderDueAt <= dueAt) return;
    clearTimeout(context.__fpLoaderDelayTimer);
  }
  context.__fpLoaderDueAt = dueAt;
  context.__fpLoaderDelayTimer = setTimeout(() => {
    context.__fpLoaderDelayTimer = null;
    // The wait may have ended meanwhile (paused, playback resumed). A paused
    // video isn't awaiting playback, but its seek may still be loading.
    if (
      context.awaitingPlayback ||
      context.resolutionSwitching ||
      context.video?.seeking
    ) {
      showLoaderNow(context);
    }
  }, delayMs);
}

function showLoader(context: any) {
  // A quality switch pauses and seeks, which fires waiting/seeking; those must
  // not flash the loader either.
  if (context.resolutionSwitching) {
    showLoaderAfterDelay(context);
    return;
  }
  showLoaderNow(context);
}

/** Seeks that load faster than this never show the loader. */
const SEEK_LOADER_GRACE_MS = 600;

// For a seek to media that still has to download. On a fast connection that
// takes a few hundred ms (e.g. 10 s back after a far jump), and showing the
// loader at once made it flash.
function showLoaderForSeek(context: any) {
  // A new wait supersedes any pending "hide once frames move".
  cancelHideOnFrames(context);
  showLoaderAfterDelay(
    context,
    context.resolutionSwitching ? undefined : SEEK_LOADER_GRACE_MS
  );
}

function showLoaderNow(context: any) {
  // A new wait supersedes any pending "hide once frames move".
  cancelHideOnFrames(context);
  if (context.loader?.style.display === "block") return;
  context.loader.style.display = "block";

  if (context.video?.offsetWidth <= 471) {
    context.playPauseButton?.classList.remove("showPlayButton");
  }
}

function hideLoader(context: any) {
  cancelHideOnFrames(context);
  clearTimeout(context.__fpLoaderDelayTimer);
  context.__fpLoaderDelayTimer = null;
  // During HLS audio-switch hold, keep spinner until SWITCHED / fallback schedules hide
  if (context.__fpAudioSwitchHoldActive) return;
  context.loader.style.display = "none"; // none
  context.playPauseButton.classList.add("showPlayButton");
}

// For "data arrived" signals (FRAG_LOADED, canplay, durationchange…). A fragment
// landing doesn't mean playback resumed: while the viewer is waiting on a play
// or a seek, only `playing`, a pause or an error may take the loader down.
function hideLoaderWhenIdle(context: any) {
  if (context.awaitingPlayback) return;
  hideLoader(context);
}

// `playing` and a resolved play() mean the browser expects to play, not that
// the picture moves: after a seek or a live-edge jump the decoder still needs
// a moment, and hiding the loader then leaves a frozen frame that looks
// stuck. Keep the loader (and awaitingPlayback) until a new frame is
// presented (requestVideoFrameCallback) or currentTime advances, whichever
// comes first. FRAME_WAIT_MAX_MS caps it so the loader can never stick
// (audio-only sources, a hidden tab with no frame callbacks).
const FRAME_WAIT_MAX_MS = 1500;

function cancelHideOnFrames(context: any) {
  const cancel = context.__fpFrameWaitCancel;
  context.__fpFrameWaitCancel = null;
  if (typeof cancel === "function") cancel();
}

function hideLoaderWhenFramesMove(context: any) {
  cancelHideOnFrames(context);
  // Playback is resuming: a delayed show (short-stall grace) must not fire
  // after the picture is already moving.
  clearTimeout(context.__fpLoaderDelayTimer);
  context.__fpLoaderDelayTimer = null;
  const video: any = context.video;
  if (!video) return;

  let finished = false;
  const startTime = video.currentTime;
  let rvfcHandle: number | null = null;

  const cleanup = () => {
    finished = true;
    video.removeEventListener("timeupdate", onTimeUpdate);
    clearTimeout(maxTimer);
    if (rvfcHandle !== null && video.cancelVideoFrameCallback) {
      video.cancelVideoFrameCallback(rvfcHandle);
    }
  };
  const done = () => {
    if (finished) return;
    cleanup();
    context.__fpFrameWaitCancel = null;
    context.awaitingPlayback = false;
    hideLoader(context);
  };
  const onTimeUpdate = () => {
    if (video.currentTime !== startTime) done();
  };

  video.addEventListener("timeupdate", onTimeUpdate);
  const maxTimer = setTimeout(done, FRAME_WAIT_MAX_MS);
  if (typeof video.requestVideoFrameCallback === "function") {
    rvfcHandle = video.requestVideoFrameCallback(() => done());
  }
  context.__fpFrameWaitCancel = cleanup;
}

function handleTitleContainer(context: any) {
  if (context.titleText) {
    context.titleElement.textContent = context.titleText;

    if (context.streamType === "live-stream") {
      context.titleElement.className = "title";
    } else {
      context.titleElement.className = "title-on-demand";
    }

    context.parentLiveTitleContainer.appendChild(context.titleElement);
  }

  if (context.streamType === "live-stream") {
    context.liveStreamDisplay.textContent = "LIVE";
    context.liveStreamDisplay.className = "liveTag";

    context.fastForwardButton.style.display = "none";
    context.rewindBackButton.style.display = "none";
    context.playbackRateButton.style.display = "none";
    context.progressBarContainer.style.display = "none";

    if (context.hasAttribute("target-live-window")) {
      context.bottomRightDiv.appendChild(context.playbackRateButton);
    } else {
      context.playbackRateButton.remove();
    }
    context.timeDisplay.style.display = "none";

    context.parentLiveTitleContainer.appendChild(context.liveStreamDisplay);
  }
}

export {
  showInitialControls,
  showAllControls,
  hideAllControls,
  hideInitControls,
  showInitControls,
  showLoader,
  showLoaderAfterDelay,
  showLoaderForSeek,
  hideLoader,
  hideLoaderWhenIdle,
  hideLoaderWhenFramesMove,
  cancelHideOnFrames,
  showbackDropColor,
  hidebackDropColor,
  handleTitleContainer,
  updateControlsVisibility,
  hideMenus,
};

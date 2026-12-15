import { EnterFullScreenIcon } from "../icons/FullScreenIcon/index";
import { PauseIcon, PlayIcon } from "../icons/PlayPauseIcon/index";
import { documentObject } from "./CustomElements";
import { createMenuHeader } from "./MenuTheme";
import { CaptionIcon } from "../icons/CaptionIcon/index";
import { showError } from "./ErrorElement";
import { changeSubtitleTrack, disableAllSubtitles } from "./SubtitleHandler";
import {
  hideInitControls,
  hideLoader,
  hideLoaderWhenIdle,
  showInitControls,
  showInitialControls,
  showLoader,
  hideMenus,
} from "./DomVisibilityManager";
import { getCastContext, isChromecastAvailable } from "./CastHandler";
import { isDurationAvailable, isIOS, renderPlaylistPanel } from "./index";
import { renderEpisodeList } from "./EpisodeList";

interface Track {
  mode: string;
  kind: string;
  label: string;
  language: string;
}

interface Context {
  subtitleContainer?: HTMLElement | null;
}

function refreshSubtitleState(
  context: Context,
  subtitleTracks:
    | ArrayLike<Track | null | undefined>
    | { [s: string]: Track | null | undefined }
) {
  const tracksArray: Track[] = Object.values(subtitleTracks).filter(
    (track): track is Track => {
      return (
        track !== null &&
        typeof track === "object" &&
        "mode" in track &&
        "kind" in track &&
        "label" in track &&
        "language" in track
      );
    }
  );

  // Clear subtitle container if it exists
  if (context.subtitleContainer) {
    context.subtitleContainer.innerHTML = "";
    context.subtitleContainer.classList.remove("contained");
  }

  // Update track elements
  tracksArray.forEach((track, index) => {
    const trackElement = document.getElementById(`track-${index}`);
    if (trackElement) {
      if (track.mode === "showing") {
        trackElement.classList.add("active");
      } else {
        trackElement.classList.remove("active");
      }
    }
  });
}

function toggleSubtitleWithKeyC(context: any) {
  const tracksArray: any[] = Array.from(context.video.textTracks);
  const currentTrackIndex = context.currentSubtitleTrackIndex;
  if (currentTrackIndex === -1) {
    console.warn("No subtitle track is currently showing.");
    return;
  }

  const currentTrack: any = tracksArray[currentTrackIndex];

  if (currentTrack.mode === "showing") {
    currentTrack.mode = "disabled";
  } else {
    currentTrack.mode = "showing";
  }
  refreshSubtitleState(context, tracksArray);
}

function toggleFullScreen(context: any) {
  const element = context.wrapper;

  if (document.fullscreenElement) {
    document.exitFullscreen();
    element.classList.remove("fullscreen");
  } else {
    element.requestFullscreen().catch((err: any) => {
      showError(context, "Error attempting to enable full-screen mode:");
    });
    context.fullScreenButton.innerHTML = EnterFullScreenIcon;
    element.classList.add("fullscreen");
  }
}

// Function to toggle the audio menu
function toggleAudioMenu(context: any) {
  if (context.audioMenu.style.display === "none") {
    context.audioMenu.style.display = "flex";
    fitMenuInPlayer(context, context.audioMenu);
  } else {
    context.audioMenu.style.display = "none";
  }
}

function toggleResolutionMenu(context: any) {
  if (context.resolutionMenu.style.display === "none") {
    context.resolutionMenu.classList.remove("expanded"); // reopen folded
    // Grid: every row shares the menu's resolution and badge columns.
    context.resolutionMenu.style.display = "grid";
    fitMenuInPlayer(context, context.resolutionMenu);
  } else {
    context.resolutionMenu.style.display = "none";
  }
}

// Limit an open menu to the space between its anchor and the player's top and
// left edges, so on small players it scrolls instead of being clipped.
function fitMenuInPlayer(context: any, menu: HTMLElement) {
  const player = context.wrapper as HTMLElement | undefined;
  if (!player || !menu) return;
  menu.style.maxHeight = "";
  menu.style.maxWidth = "";
  const playerRect = player.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  if (!playerRect.height || !menuRect.height) return;
  const margin = 6;
  const height = menuRect.bottom - playerRect.top - margin;
  const width = menuRect.right - playerRect.left - margin;
  // Keep any narrower max-width the stylesheet sets (e.g. audio/subtitle cap).
  const cssMax = parseFloat(getComputedStyle(menu).maxWidth);
  const cap = Number.isFinite(cssMax) ? Math.min(width, cssMax) : width;
  if (height > 0) menu.style.maxHeight = `${Math.floor(height)}px`;
  if (cap > 0) menu.style.maxWidth = `${Math.floor(cap)}px`;

  // A scrolling menu opens with the selected row in view (e.g. 144p at the
  // bottom of a long quality list), not always at the top.
  menu.scrollTop = 0;
  const active = menu.querySelector(".active") as HTMLElement | null;
  if (active && menu.scrollHeight > menu.clientHeight) {
    const top =
      active.offsetTop - (menu.clientHeight - active.offsetHeight) / 2;
    menu.scrollTop = Math.max(0, top);
  }
}

// Function to toggle visibility of playback rate buttons
function togglePlaybackRateButtons(context: any) {
  if (context.playbackRateDiv.style.display === "none") {
    context.playbackRateDiv.style.display = "flex";
  } else {
    context.playbackRateDiv.style.display = "none";
  }
}

function initializeControlsAfterPlayClick(context: any) {
  context.wrapper.classList.add("initialized");
  ignoreStaleHover(context.playPauseButton);
  context.playPauseButton.classList.add("initialized");
  context.bottomRightDiv.classList.add("initialized");
  context.titleElement.classList.add("initialized");
  context.leftControls.classList.add("initialized");
  context.progressBar.classList.add("initialized");
  context.parentVolumeDiv.classList.add("initialized");
}

function getRemotePlaybackInstance(context: any) {
  if (!(window as any)?.cast?.framework?.RemotePlayer) {
    console.warn("Cast SDK not available yet.");
    return { remotePlayer: null, remotePlayerController: null };
  }

  const remotePlayer = new (window as any).cast.framework.RemotePlayer();
  const remotePlayerController = new (
    window as any
  ).cast.framework.RemotePlayerController(remotePlayer);
  return { remotePlayer, remotePlayerController };
}

// Handle Play/Pause logic for Chromecast
function toggleRemotePlayback(context: any) {
  let { remotePlayer, remotePlayerController } =
    getRemotePlaybackInstance(context);

  if (
    remotePlayer?.playerState === "PAUSED" &&
    remotePlayer?.isPaused &&
    remotePlayer?.playerState !== "PLAYING"
  ) {
    remotePlayerController.playOrPause();
    context.pausedOnCasting = false;
    context.playPauseButton.innerHTML = PauseIcon;
    localStorage.setItem("pausedOnCasting", "false");
  } else {
    remotePlayerController.playOrPause();
    context.pausedOnCasting = true;
    context.playPauseButton.innerHTML = PlayIcon;
    localStorage.setItem("pausedOnCasting", "true");
  }
}

/**
 * The first play click hides the centre play button and shows it again in the
 * control bar. Chrome can keep matching :hover on it after that, so it stayed
 * highlighted with the pointer elsewhere. Ignore hover until the pointer
 * really moves over the button.
 */
function ignoreStaleHover(button: HTMLElement) {
  if (button.classList.contains("initialized")) return;
  button.classList.add("staleHover");
  button.addEventListener(
    "pointermove",
    () => button.classList.remove("staleHover"),
    { once: true }
  );
}

function localPlayerLogic(
  context: any,
  playbackId: string | null,
  thumbnailUrlFinal: string | null,
  streamType: string | null
) {
  initializeControlsAfterPlayClick(context);
  ensureCanplayControlsListener(context, playbackId, streamType);

  if (!context.video.paused) {
    context.video.pause();
    context.playPauseButton.innerHTML = PlayIcon;
    return;
  }

  if (!context.initialPlayClick) hideInitControls(context);
  // Call play() now, inside the click, whatever the readyState. The browser
  // starts as soon as it has data, and the click still counts as a user
  // gesture. Deferring play() to `canplay` on a slow network lets that gesture
  // expire (unmuted play is then refused) and leaves a frame with no loader,
  // no play button and no controls.
  context.awaitingPlayback = true;
  if (context.video.readyState < 3) showLoader(context);
  context.playPauseButton.innerHTML = PauseIcon;

  context.video
    .play()
    .then(() => {
      // No hideLoader here: `playing` fires before this resolves and hides
      // the loader once frames move (or the seek hold does, when active).
      context.initialPlayClick = true;
      showInitialControls(
        context,
        context.video.offsetWidth,
        playbackId,
        thumbnailUrlFinal ?? context.thumbnailUrlFinal,
        streamType
      );
    })
    .catch((error: any) => {
      // AbortError: a pause or a new source interrupted this play(); whoever
      // did that owns the UI now.
      if (error?.name === "AbortError") return;
      console.error("Error playing video:", error?.message, error);
      context.awaitingPlayback = false;
      hideLoader(context);
      context.playPauseButton.innerHTML = PlayIcon;
      // Never strand the viewer on a bare frame: bring the play button back.
      if (!context.initialPlayClick) showInitControls(context);
    });
}

// Registered once. It used to be added on every play/pause click, so each
// click stacked another permanent canplay listener.
function ensureCanplayControlsListener(
  context: any,
  playbackId: string | null,
  streamType: string | null
) {
  if (context.__fpCanplayControlsBound) return;
  context.__fpCanplayControlsBound = true;
  context.video.addEventListener("canplay", () => {
    context.isLoading = false;
    if (isDurationAvailable(context)) hideLoaderWhenIdle(context);
    if (context.initialPlayClick) {
      showInitialControls(
        context,
        context.video.offsetWidth,
        playbackId,
        context.thumbnailUrlFinal,
        streamType
      );
    }
  });
}

function PlaylistNextButtonClickHandler(context: any) {
  context.nextButton.addEventListener("click", () => {
    try {
      if (typeof context.customNext === "function") {
        // Allow users to provide their own handler (receives context)
        context.customNext(context);
        return;
      }
    } catch (err) {
      console.error(
        "customNext handler threw an error; falling back to default next()",
        err
      );
    }
    context.next();
  });
}

function PlaylistPrevButtonClickHandler(context: any) {
  context.prevButton.addEventListener("click", () => {
    try {
      if (typeof context.customPrev === "function") {
        // Allow users to provide their own handler (receives context)
        context.customPrev(context);
        return;
      }
    } catch (err) {
      console.error(
        "customPrev handler threw an error; falling back to default previous()",
        err
      );
    }
    context.previous();
  });
}

function playlistButtonClickHandler(context: any) {
  // Ensure outside click handler is registered once
  if (!context._externalPlaylistOutsideHandlerRegistered) {
    context.wrapper.addEventListener(
      "click",
      (evt: Event) => {
        if (!context.hideDefaultPlaylistPanel) return;
        if (!context.externalPlaylistOpen) return;
        const target = evt.target as Node;
        const clickedButton =
          target === context.playlistButton ||
          context.playlistButton.contains(target);
        // Consider it inside only if the click is within one of the slotted custom panels
        const children: Element[] = context.playlistSlot
          ? Array.from(context.playlistSlot.children)
          : [];
        const clickedInsideCustomPanel = children.some((child) =>
          child.contains(target)
        );
        if (!clickedButton && !clickedInsideCustomPanel) {
          context.externalPlaylistOpen = false;
          // Disable pointer events only on custom panel(s)
          children.forEach(
            (child) => ((child as HTMLElement).style.pointerEvents = "none")
          );
          context.dispatchEvent(
            new CustomEvent("playlisttoggle", {
              detail: {
                open: false,
                hasPlaylist:
                  Array.isArray(context.playlist) &&
                  context.playlist.length > 0,
                currentIndex: context.currentIndex,
                totalItems: Array.isArray(context.playlist)
                  ? context.playlist.length
                  : 0,
                playbackId: context.playbackId ?? null,
              },
              bubbles: true,
              composed: true,
            })
          );
        }
      },
      true
    );
    context._externalPlaylistOutsideHandlerRegistered = true;
  }

  context.playlistButton.addEventListener("click", () => {
    if (context.hideDefaultPlaylistPanel || !context.playlistPanel) {
      // Emit event for host page to toggle its own playlist panel
      const nextOpen = !context.externalPlaylistOpen;
      context.externalPlaylistOpen = nextOpen;
      // Enable/disable pointer events only on slotted custom panel(s)
      const children: Element[] = context.playlistSlot
        ? Array.from(context.playlistSlot.children)
        : [];
      children.forEach(
        (child) =>
          ((child as HTMLElement).style.pointerEvents = nextOpen
            ? "auto"
            : "none")
      );
      context.dispatchEvent(
        new CustomEvent("playlisttoggle", {
          detail: {
            open: nextOpen,
            hasPlaylist:
              Array.isArray(context.playlist) && context.playlist.length > 0,
            currentIndex: context.currentIndex,
            totalItems: Array.isArray(context.playlist)
              ? context.playlist.length
              : 0,
            playbackId: context.playbackId ?? null,
          },
          bubbles: true,
          composed: true,
        })
      );
      return;
    }

    const isOpen = context.playlistPanel.classList.contains("open");
    if (isOpen) {
      context.playlistPanel.classList.remove("open");
      context.playlistPanel.classList.add("closing");
      setTimeout(() => {
        context.playlistPanel.classList.remove("closing");
      }, 200);
    } else {
      hideMenus(context);
      renderPlaylistPanel(context);
      if (context.playlistPanel) {
        context.playlistPanel.style.display = "block";
        context.playlistPanel.classList.add("open");
      }
    }
  });
}

function toggleVideoPlayback(
  context: any,
  playbackId: string | null,
  thumbnailUrlFinal: string | null,
  streamType: string | null
): void {
  const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  const isIosDevice = isIOS(context);
  const chromecastAvailable = isChromecastAvailable();
  const castContext = isIosDevice ? null : getCastContext();
  const { remotePlayer } = isIosDevice
    ? { remotePlayer: null }
    : getRemotePlaybackInstance(context);

  if (isSafari || !chromecastAvailable) {
    localPlayerLogic(context, playbackId, thumbnailUrlFinal, streamType);
    return;
  }

  if (!isIosDevice && chromecastAvailable && remotePlayer?.canSeek !== false) {
    toggleRemotePlayback(context);
    return;
  }

  localStorage.removeItem("pausedOnCasting");
  if (!isIosDevice && castContext) {
    castContext.endCurrentSession(true);
  }
  localPlayerLogic(context, playbackId, thumbnailUrlFinal, streamType);
}

// Episode list methods
function toggleEpisodeList(context: any) {
  if (context.episodeListPanel && context.episodeListToggleButton) {
    context.isEpisodeListVisible = !context.isEpisodeListVisible;

    if (context.isEpisodeListVisible) {
      context.episodeListPanel.style.display = "block";
      context.episodeListToggleButton.innerHTML = "✕";
      context.episodeListToggleButton.title = "Hide Episode List";
      renderEpisodeList(context);
    } else {
      context.episodeListPanel.style.display = "none";
      context.episodeListToggleButton.innerHTML = "📺";
      context.episodeListToggleButton.title = "Show Episode List";
    }
  }
}

function toggleSubtitlesMenu(context: any) {
  if (context.subtitleMenu.style.display === "flex") {
    context.subtitleMenu.style.display = "none";
    return;
  }

  if (!context.video?.textTracks) {
    console.error("Video or textTracks is not available.");
    return;
  }

  while (context.subtitleMenu.firstChild) {
    context.subtitleMenu.firstChild.remove();
  }

  context.subtitleMenu.appendChild(
    createMenuHeader("Subtitles", CaptionIcon, () => {
      context.subtitleMenu.style.display = "none";
    })
  );

  const hideSubtitlesButton = documentObject.createElement("button");
  hideSubtitlesButton.textContent = "Off";
  hideSubtitlesButton.className = "offSubtitles";
  hideSubtitlesButton.addEventListener("click", () => {
    disableAllSubtitles(context, { emitEvent: true });
    context.subtitleMenu.style.display = "none"; // Close the subtitle menu
  });
  context.subtitleMenu.appendChild(hideSubtitlesButton);

  // Convert textTracks to an array
  const tracksArray = Array.from(context.video.textTracks);

  // Check if any track is currently showing
  let anyTrackShowing = tracksArray.some(
    (track: any) => track.mode === "showing"
  );

  // Iterate over each text track and use the track index
  for (let index = 0; index < tracksArray.length; index++) {
    const track: any = tracksArray[index];
    const menuItem = documentObject.createElement("button");
    menuItem.className = "subtitleSelectorButtons";
    menuItem.textContent = track.label ?? `Language ${index + 1}`;

    menuItem.addEventListener("click", () => {
      changeSubtitleTrack(context, index, { emitEvent: true }); // Pass the track index
    });

    if (track.mode === "showing") {
      menuItem.classList.add("active");
      context.currentSubtitleTrackIndex = index;
    }

    context.subtitleMenu.appendChild(menuItem);
  }

  // Handle "Off" button active state
  if (!anyTrackShowing) {
    hideSubtitlesButton.classList.add("active");
  }

  context.subtitleMenu.style.display = "flex";
  context.subtitleMenu.className = "subtitle-menu";
  context.subtitleMenu.style.flexDirection = "column";
  context.subtitleMenu.style.color = "#000";
  fitMenuInPlayer(context, context.subtitleMenu);
}

function hideShowSubtitlesMenu(context: any) {
  if (context.subtitleMenu.style.display === "none") {
    context.subtitleMenu.style.display = "flex";
    fitMenuInPlayer(context, context.subtitleMenu);
  } else {
    context.subtitleMenu.style.display = "none";
  }
}

function storeSubtitleLanguage(language: string) {
  localStorage.setItem("selectedSubtitleLanguage", language);
}

function getStoredSubtitleLanguage() {
  return localStorage.getItem("selectedSubtitleLanguage") ?? "en"; // Default to English
}

function switchSubtitleTrackOnChromecast(trackIndex: number) {
  const castContext = getCastContext();
  const session = castContext.getCurrentSession();
  if (session) {
    const media = session.getMediaSession();
    const track = media.getTracks()[trackIndex];
    if (track) {
      media.setTextTrack(track);
    }
  }
}

export {
  toggleSubtitleWithKeyC,
  toggleFullScreen,
  toggleAudioMenu,
  toggleResolutionMenu,
  togglePlaybackRateButtons,
  toggleVideoPlayback,
  toggleEpisodeList,
  toggleSubtitlesMenu,
  getRemotePlaybackInstance,
  PlaylistPrevButtonClickHandler,
  initializeControlsAfterPlayClick,
  storeSubtitleLanguage,
  getStoredSubtitleLanguage,
  switchSubtitleTrackOnChromecast,
  PlaylistNextButtonClickHandler,
  playlistButtonClickHandler,
  hideShowSubtitlesMenu,
};

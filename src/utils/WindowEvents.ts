import { updateChapterMarkers } from "./ChaptersHandlers";
import { resizeVideoWidth } from "./ResizeVideo";
import { resumePlaybackOnLoadOnActiveSession } from "./VideoListeners";

interface VideoPlayerContext {
  video: HTMLVideoElement;
  initialPlayClick: boolean;
  playPauseButton: HTMLButtonElement;
  volumeControl: HTMLInputElement;
  volumeButton: HTMLButtonElement;
}

function WindowEvents(context: VideoPlayerContext) {
  let resizeDebounce: ReturnType<typeof setTimeout> | undefined;
  const runResizeLayout = () => {
    resizeVideoWidth(context);
    if (context.video.readyState >= 1) {
      updateChapterMarkers(context);
    } else {
      context.video.addEventListener(
        "loadedmetadata",
        () => updateChapterMarkers(context),
        { once: true }
      );
    }

    if (context.video.offsetWidth >= 471 && context.initialPlayClick) {
      context.playPauseButton.style.position = "absolute";
    }
  };

  window.addEventListener("resize", () => {
    clearTimeout(resizeDebounce);
    resizeDebounce = setTimeout(() => {
      resizeDebounce = undefined;
      // Defer heavy layout (resizeVideoWidth) so DevTools does not attribute it
      // to the setTimeout handler (>~50ms triggers [Violation]).
      requestAnimationFrame(runResizeLayout);
    }, 120);
  });

  // The page can resize the player without resizing the window (a panel or
  // modal opening, a container changing width). Re-run the same layout then,
  // or the controls keep the previous size's layout until the next click.
  const host = context as unknown as HTMLElement & {
    playerResizeObserver?: ResizeObserver;
  };
  if (typeof ResizeObserver !== "undefined" && host instanceof HTMLElement) {
    let lastWidth = -1;
    let lastHeight = -1;
    host.playerResizeObserver?.disconnect();
    host.playerResizeObserver = new ResizeObserver((entries) => {
      const box = entries[entries.length - 1]?.contentRect;
      if (!box || !box.width || !box.height) return;
      const width = Math.round(box.width);
      const height = Math.round(box.height);
      if (width === lastWidth && height === lastHeight) return;
      const first = lastWidth < 0;
      lastWidth = width;
      lastHeight = height;
      if (first) return; // initial size: load/play already lay it out
      clearTimeout(resizeDebounce);
      resizeDebounce = setTimeout(() => {
        resizeDebounce = undefined;
        requestAnimationFrame(runResizeLayout);
      }, 120);
    });
    host.playerResizeObserver.observe(host);
  }

  // "videoPaused" on the player lets CSS place captions clear of the paused
  // controls (compact players keep the centre buttons up while paused).
  const wrapper = (context as any).wrapper as HTMLElement | undefined;
  const syncPaused = () =>
    wrapper?.classList.toggle("videoPaused", context.video.paused);
  ["play", "playing", "pause", "emptied"].forEach((type) =>
    context.video.addEventListener(type, syncPaused)
  );
  syncPaused();

  window.addEventListener("load", () => {
    requestAnimationFrame(() => {
      resizeVideoWidth(context);
      updateChapterMarkers(context);
      resumePlaybackOnLoadOnActiveSession(context);
    });
  });

  window.addEventListener("DOMContentLoaded", () => {
    const savedVolume: number = Number.parseFloat(
      localStorage.getItem("savedVolume") ?? "0.6"
    );
    const volumeButtonIcon: string =
      localStorage.getItem("savedVolumeIcon") ?? "";

    context.volumeControl.value = savedVolume.toString(); // If volumeControl expects a string
    context.video.volume = savedVolume; // Assigning as a number

    if (volumeButtonIcon) {
      context.volumeButton.innerHTML = volumeButtonIcon;
    }
  });
}

export { WindowEvents };

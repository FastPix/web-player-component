import { videoListeners } from "./utils/VideoListeners";
import { applyMenuTheme, createMenuHeader } from "./utils/MenuTheme";
import { SpeedIcon } from "./icons/SpeedIcon/index";
import type { VideoCodecChoice } from "./utils/codecSelection.js";
import { KeyBoardInputManager } from "./utils/KeyboardHandler";
import {
  playlistButtonClickHandler,
  PlaylistNextButtonClickHandler,
  PlaylistPrevButtonClickHandler,
  toggleVideoPlayback,
} from "./utils/ToggleController";
import { WindowEvents } from "./utils/WindowEvents";
import { initializeLazyLoadStream } from "./utils/LazyLoadingHandler";
import { updateChapterMarkers } from "./utils/ChaptersHandlers";
import { CaptionIcon } from "./icons/CaptionIcon/index";
import { ResolutionIcon } from "./icons/ResolutionIcon/index";
import { AudioIcon } from "./icons/AudioIcon/index";
import { PipIcon } from "./icons/PipIcon/index";
import { FastForwardIcon } from "./icons/FastForwardIcon.ts/index";
import { RewindIcon } from "./icons/RewindIcon/index";
import { PlayIcon } from "./icons/PlayPauseIcon/index";
import {
  getEffectivePlaybackRate,
  shouldForwardRateChange,
} from "./utils/SeekHold";
import { VolumeHighIcon } from "./icons/VolumeIcon/index";
import { skeleton } from "./utils/InnerHtml";
import { fullScreenChangeHandler } from "./utils/FullScreenChangeHandler";
import { customizeThumbnail } from "./utils/thumbnailSeeking";
import {
  handleTitleContainer,
  hideMenus,
  showLoader,
  hideLoader,
} from "./utils/DomVisibilityManager";
import {
  hideDefaultSubtitlesStyles,
  disableAllSubtitles,
} from "./utils/SubtitleHandler";
import type HlsInstance from "hls.js";
import "./types/global";
import {
  configHls,
  directResumePlaybackAfterAudioTrackChange,
  ensureHlsRuntime,
  getHlsConstructor,
  hlsListeners,
  getFormattedAudioTracks,
  getFormattedSubtitleTracks,
  nudgePlaybackAfterAudioTrackSwitch,
  shouldUseLightweightAudioTrackSwitchPath,
  applyAudioTrackSwitch,
  teardownHlsWindowNetworkListeners,
  rebuildAudioMenuUI,
  runAfterNextPaint,
  streamTypeHlsOverrides,
} from "./utils/HlsManager";
import {
  applyQualityAuto,
  getFormattedQualityLevels,
  getPlaybackQualityState,
  setQualityLevelForContext,
} from "./utils/qualityResolution";
import {
  configureForiOS,
  restoreVolumeSettings,
} from "./utils/VolumeController";
import {
  audioButtonClickHandler,
  fastForwardRewindButtonClickHandler,
  fullScreenButtonClickHandler,
  pipButtonClickHandler,
  playbackRateButtonClickHandler,
  subtileButtonClickHandler,
  VolumeButtonClickHandler,
} from "./utils/ClickHandlers";
import {
  EnterFullScreenIcon,
  ExitFullScreenIcon,
} from "./icons/FullScreenIcon/index";
import {
  adjustCurrentTimeBy,
  DrmSetup,
  getSRC,
  isDurationAvailable,
  receiveAttributes,
  renderPlaylistPanel,
  setStreamUrl,
  updateTimeDisplay,
  videoEvents,
} from "./utils/index";
import { documentObject, windowObject } from "./utils/CustomElements";
import {
  parseAndSetDefaultPlaybackRate,
  setPlaybackRate,
} from "./utils/PlaybackRatesHandler";
import { initializeAnalytics } from "./utils/IntegrateAnlytics";
import {
  isChromecastConnected,
  loadCastAPI,
  setupChromecast,
  syncVolumeWithChromecast,
} from "./utils/CastHandler";
import { ChromecastIcon } from "./icons/ChromecastIcon/index";

import { PlaylistIcon } from "./icons/PlaylistIcon/index";
import {
  initializeShoppable,
  populateSidebarProducts,
} from "./utils/ShoppableVideo";
import { resizeVideoWidth } from "./utils/ResizeVideo";
import { initPlaylistControls } from "./utils/PlaylistHandler";

/**
 * Run as soon as the bundle loads (before the class body) so `:not(:defined)` hides
 * slottables before first paint when possible.
 */
function installFastpixSlotFoucGuard() {
  if (typeof document === "undefined") return;
  if (document.getElementById("fastpix-ce-slot-fouc")) return;
  const s = document.createElement("style");
  s.id = "fastpix-ce-slot-fouc";
  s.textContent =
    "fastpix-player:not(:defined) > * { display: none !important; }";
  document.head.appendChild(s);
}

installFastpixSlotFoucGuard();

// Shoppable types
type ShoppableSidebarConfig = {
  startState?: "openOnPlay" | "closed";
  autoClose?: number;
  bannerMessage?: string;
  showPostPlayOverlay?: boolean;
};

// Helpers to reduce cognitive complexity in playlist handling
function normalizePlaylistInput(playlistJson: any[]): any[] {
  return playlistJson
    .map((it: any) => {
      const playbackId = it.playbackId ?? it["playback-id"];
      if (!playbackId) return null;
      return {
        playbackId,
        token: it.token ?? it["token"],
        drmToken: it.drmToken ?? it["drm-token"],
        customDomain: it.customDomain ?? it["custom-domain"],

        // Overlay window fields (seconds)
        skipIntroStart: it.skipIntroStart ?? it["skip-intro-start"],
        skipIntroEnd: it.skipIntroEnd ?? it["skip-intro-end"],
        nextEpisodeOverlay:
          it.nextEpisodeOverlay ?? it["next-episode-button-overlay"],
        title: it.title,
        description: it.description,
        thumbnail: it.thumbnail,
        duration: it.duration,
      };
    })
    .filter(Boolean);
}

function computeInitialIndexForPlaylist(self: any): number {
  const preferredPlaybackId = self.defaultPlaybackId ?? null;
  if (!preferredPlaybackId) return 0;
  const preferredIndex = self.playlist.findIndex(
    (p: any) => p.playbackId === preferredPlaybackId
  );
  return Math.max(preferredIndex, 0);
}

function updateInitialPlayButtonVisibility(self: any): void {
  if (!self.playPauseButton) return;
  const hasAutoPlay =
    self.hasAttribute("auto-play") || self.hasAttribute("loop-next");
  const initialPlayButtonValue = getComputedStyle(self)
    .getPropertyValue("--initial-play-button")
    .trim();

  if (Array.isArray(self.playlist) && self.playlist.length > 0) {
    if (hasAutoPlay || initialPlayButtonValue === "none") {
      self.playPauseButton.style.setProperty("display", "none");
    } else {
      self.playPauseButton.style.setProperty("display", "flex");
    }
  } else {
    self.playPauseButton.style.setProperty(
      "display",
      "var(--initial-play-button, flex)"
    );
  }
}

function loadCurrentPlaylistItemAndRender(self: any): void {
  const current = self.playlist[self.currentIndex];
  if (!current?.playbackId) return;

  const hasAutoPlay =
    self.hasAttribute("auto-play") || self.hasAttribute("loop-next");
  if (hasAutoPlay) {
    showLoader(self);
  }

  self.loadByPlaybackId(current.playbackId, {
    token: current.token,
    drmToken: current.drmToken,
    customDomain: current.customDomain,
  });

  if (
    !self.hideDefaultPlaylistPanel &&
    typeof renderPlaylistPanel === "function" &&
    self.playlistPanel
  ) {
    renderPlaylistPanel(self);
  }
}

// Render (or clear) the built-in subtitle container for the active cue.
// hide-native-subtitles keeps the container empty even when subtitles are on.
function updateNativeSubtitleContainer(self: any, track: TextTrack): void {
  const container = self.subtitleContainer;

  if (self.hasAttribute("hide-native-subtitles")) {
    container.innerHTML = "";
    container.classList.remove("contained");
    return;
  }

  const cue =
    track.activeCues && track.activeCues.length > 0
      ? track.activeCues[0]
      : null;

  if (cue && self.initialPlayClick) {
    // Never assign cue text to innerHTML: it comes from the stream and could
    // carry markup like <img onerror>. getCueAsHTML() is the browser's safe
    // WebVTT parser: it keeps <b>, <i>, <u>, <ruby> and <c.class> styling and
    // turns everything else into plain text.
    const html =
      typeof (cue as any).getCueAsHTML === "function"
        ? (cue as any).getCueAsHTML()
        : documentObject.createTextNode(String((cue as any).text ?? ""));
    container.replaceChildren(html);
    container.classList.add("contained");
  } else {
    container.innerHTML = "";
    container.classList.remove("contained");
  }
}

// Emit fastpixsubtitlecue with the current cue text/timing so external UIs can render.
// Like the built-in container, report no cue until the first play: start-time
// seeks while paused and would otherwise surface a cue before playback begins.
function dispatchSubtitleCue(self: any, track: TextTrack): void {
  try {
    const started = !!self.initialPlayClick;
    const activeText =
      started && track.activeCues && track.activeCues.length > 0
        ? (((track.activeCues[0] as any).text as string) ?? "")
        : "";
    const activeCue =
      started && track.activeCues ? (track.activeCues[0] as any) : null;

    self.dispatchEvent(
      new CustomEvent("fastpixsubtitlecue", {
        detail: {
          text: activeText,
          language: track.language || undefined,
          startTime:
            typeof activeCue?.startTime === "number"
              ? activeCue.startTime
              : undefined,
          endTime:
            typeof activeCue?.endTime === "number"
              ? activeCue.endTime
              : undefined,
        },
      })
    );
  } catch {
    // ignore subtitle cue dispatch errors
  }
}

// Parse the playback-rates attribute (or default set) and build the rate-menu buttons.
function setupPlaybackRates(self: any): void {
  if (self.playbackRatesAttribute === null) {
    self.playbackRates = [1, 1.2, 1.5, 1.7, 2];
  } else {
    const parsedPlaybackRates = self.playbackRatesAttribute
      .split(" ")
      .map((rate: string) => Number.parseFloat(rate));

    const uniquePlaybackRates = [...new Set(parsedPlaybackRates)];
    self.playbackRates.splice(
      0,
      self.playbackRates.length,
      ...uniquePlaybackRates
    );
  }

  self.playbackRateDiv = documentObject.createElement("div");
  self.playbackRateDiv.className = "playbackRate-menu";
  self.playbackRateDiv.style.display = "none";
  // Header shows only in the glass theme (hidden by CSS in classic).
  self.playbackRateDiv.appendChild(
    createMenuHeader("Playback speed", SpeedIcon, () => {
      self.playbackRateDiv.style.display = "none";
    })
  );

  const defaultRate = parseAndSetDefaultPlaybackRate(
    self.defaultPlaybackRateAttribute
  );
  if (defaultRate) {
    self.defaultPlaybackRate = defaultRate;
  }

  self.playbackRates.forEach((rate: any) => {
    const button = documentObject.createElement("button");
    button.style.padding = "5px 6px";
    button.textContent = `${rate}x`;
    button.title = `${rate}x`;
    button.className = "playbackRateButton";

    // Pre-select default as active before any click
    if (String(rate) === String(self.defaultPlaybackRate)) {
      button.classList.add("active");
      self.lastClickedPlaybackRateButton = button;
    }

    button.addEventListener("click", () => {
      // Ensure any previously active buttons are cleared before applying
      try {
        const all = self.playbackRateDiv?.querySelectorAll(
          ".playbackRateButton.active"
        );
        all?.forEach((el: Element) => el.classList.remove("active"));
      } catch {}
      setPlaybackRate(self, rate, button);
    });

    self.playbackRateDiv?.appendChild(button);
  });
}

// Build the default playlist panel, or an internal slot container when the
// default panel is hidden (so user-provided panels live inside the player).
function setupPlaylistPanel(self: any): void {
  if (!self.hideDefaultPlaylistPanel) {
    self.playlistPanel = document.createElement("div");
    self.playlistPanel.className = "playlist-panel";
    self.playlistPanel.style.maxHeight = "400px";

    const header = document.createElement("div");
    header.className = "playlist-header";
    header.textContent = "Episode List";

    self.playlistItems = document.createElement("div");
    self.playlistItems.className = "playlist-items-wrapper";

    self.playlistPanel.appendChild(header);
    self.bottomRightDiv.appendChild(self.playlistPanel);
    return;
  }

  // Create an internal slot container so user panels live inside fullscreen element
  self.playlistSlot = document.createElement("div");
  self.playlistSlot.className = "playlist-slot";
  // Minimal defaults; positioned relative to controls container
  self.playlistSlot.style.position = "absolute";
  self.playlistSlot.style.top = "0";
  self.playlistSlot.style.left = "0";
  self.playlistSlot.style.right = "0";
  self.playlistSlot.style.bottom = "0";
  self.playlistSlot.style.opacity = "0";
  self.playlistSlot.style.transition = "opacity 0.9s ease";
  self.playlistSlot.style.pointerEvents = "none";
  self.playlistSlot.style.zIndex = "9999";
  self.controlsContainer.appendChild(self.playlistSlot);

  // Move any declarative slotted children into the slot container
  const slotted = Array.from(self.children).filter((el: any) => {
    const slotAttr = el.getAttribute("slot");
    const dataSlot = el.dataset.fastpixSlot;
    return slotAttr === "playlist-panel" || dataSlot === "playlist-panel";
  });
  slotted.forEach((el: any) => self.playlistSlot?.appendChild(el));
}

// Apply a playlist item's per-item overlay timings (skip-intro / next-episode)
// as attributes + instance fields, clearing any stale ones first.
function applyPlaylistItemOverlays(self: any, item: any): void {
  try {
    const sStart =
      item?.skipIntroStart == null
        ? Number.NaN
        : Number.parseFloat(item.skipIntroStart);
    const sEnd =
      item?.skipIntroEnd == null
        ? Number.NaN
        : Number.parseFloat(item.skipIntroEnd);
    const nextEp =
      item?.nextEpisodeOverlay == null
        ? Number.NaN
        : Number.parseFloat(item.nextEpisodeOverlay);

    self.removeAttribute("skip-intro-start");
    self.removeAttribute("skip-intro-end");
    self.removeAttribute("next-episode-button-overlay");

    if (Number.isFinite(sStart)) {
      self.setAttribute("skip-intro-start", String(sStart));
      self.skipIntroStart = sStart;
    } else {
      self.skipIntroStart = null;
    }

    if (Number.isFinite(sEnd)) {
      self.setAttribute("skip-intro-end", String(sEnd));
      self.skipIntroEnd = sEnd;
    } else {
      self.skipIntroEnd = null;
    }

    if (Number.isFinite(nextEp)) {
      self.setAttribute("next-episode-button-overlay", String(nextEp));
      self.nextEpisodeOverlayStart = nextEp;
    } else {
      self.nextEpisodeOverlayStart = null;
    }
  } catch {}
}

// Teardown the current source and load the given playlist item, refreshing the
// loader, per-item overlays, and the playlist panel. Shared by next()/previous().
function switchToPlaylistItem(self: any, item: any): void {
  if (!item?.playbackId) return;

  // Lightweight teardown before switching
  self.destroy();

  // If PiP is active, mark intent to re-enter after the new source is ready
  try {
    if ((document as any).pictureInPictureElement) {
      self._reenterPiPOnReady = true;
      (document as any).exitPictureInPicture?.();
    }
  } catch {}

  // Hide controls while loading the upcoming item
  if (self.controlsContainer) {
    self.controlsContainer.style.setProperty("--controls", "none");
  }

  // Show loader for smooth transition
  showLoader(self);

  applyPlaylistItemOverlays(self, item);

  self.loadByPlaybackId(item.playbackId, {
    token: item.token,
    drmToken: item.drmToken,
    customDomain: item.customDomain,
  });

  // Update playlist panel to reflect the new active item
  if (
    !self.hideDefaultPlaylistPanel &&
    typeof renderPlaylistPanel === "function" &&
    self.playlistPanel
  ) {
    renderPlaylistPanel(self);
  }
}

// When using an external playlist panel, close it after a selection and notify listeners.
function closeExternalPlaylistPanel(self: any): void {
  if (!self.hideDefaultPlaylistPanel || !self.externalPlaylistOpen) return;

  self.externalPlaylistOpen = false;
  const children: Element[] = self.playlistSlot
    ? Array.from(self.playlistSlot.children)
    : [];
  children.forEach(
    (child) => ((child as HTMLElement).style.pointerEvents = "none")
  );
  self.dispatchEvent(
    new CustomEvent("playlisttoggle", {
      detail: {
        open: false,
        hasPlaylist: Array.isArray(self.playlist) && self.playlist.length > 0,
        currentIndex: self.currentIndex,
        totalItems: Array.isArray(self.playlist) ? self.playlist.length : 0,
        playbackId: self.playbackId ?? null,
      },
      bubbles: true,
      composed: true,
    })
  );
}

// Convert an HH:MM:SS timestamp to seconds.
function timeToSeconds(timeStr: string): number {
  const [h, m, s] = timeStr.split(":").map(Number);
  return h * 3600 + m * 60 + s;
}

export class FastPixPlayer extends windowObject.HTMLElement {
  [x: string]: any;
  _readyState: number;
  hls: HlsInstance | null;
  video: HTMLVideoElement;
  resolutionFlagPause: boolean;
  isLoading: boolean;
  isOnline: boolean;
  userSelectedLevel: number | null;
  isBufferFlushed: boolean;
  isBuffering: boolean;
  pauseAfterLoading: boolean;
  resolutionSwitching: boolean;
  disabledAllCaptions: boolean;
  progressBarVisible: boolean;
  pausedOnCasting: boolean;
  cache: Map<string, unknown>;
  initialPlayClick: boolean;
  isInitialLoad: boolean;
  videoEnded: boolean;
  isError: boolean;
  currentSubtitleTrackIndex: number;
  chapters: any;
  _src: string | null;
  previousChapter: any;
  playlist: any[] = [];
  currentIndex: number = 0;
  retryButtonVisible: boolean;

  // Public track state for external UIs (e.g. Shorts React app)
  audioTracks: {
    id: number;
    label: string;
    language?: string;
    isDefault: boolean;
    isCurrent: boolean;
  }[] = [];
  subtitleTracks: {
    id: number;
    label: string;
    language?: string;
    isDefault: boolean;
    isCurrent: boolean;
  }[] = [];
  currentAudioTrackId: number | null = null;
  currentSubtitleTrackId: number | null = null;
  wrapper: HTMLElement;
  controlsContainer: HTMLElement;
  leftControls: HTMLElement;
  mobileControls: HTMLElement;
  mobileControlButtonsBlock: HTMLElement;
  timeDisplay: HTMLElement;
  subtitleMenu: HTMLDivElement;
  ccButton: HTMLButtonElement;
  playbackRateDiv?: HTMLDivElement;
  isMuted?: boolean;
  resolutionMenu: HTMLDivElement;
  audioMenu: HTMLDivElement;
  retryButton: HTMLButtonElement;
  forwardRewindControlsWrapper: HTMLElement;
  progressBarContainer: HTMLDivElement;
  thumbnail: HTMLDivElement;
  thumbnailSeekingContainer: HTMLDivElement;
  chapterDisplay: HTMLDivElement;
  progressBar: any;
  currentCastSession: any;
  castMediaDuration: number | null;
  playPauseButton: HTMLButtonElement;
  bottomRightDiv: HTMLDivElement;
  resolutionMenuButton: HTMLButtonElement;
  subtitleContainer: HTMLDivElement;
  wasPausedBeforeSwitch: boolean;
  wasManuallyPaused: boolean;
  audioMenuButton: HTMLButtonElement;
  videoOverLay: HTMLDivElement;
  pipButton: HTMLButtonElement;
  fullScreenButton: HTMLButtonElement;
  fastForwardButton: HTMLButtonElement;
  rewindBackButton: HTMLButtonElement;
  forwardSeekOffset?: number | null;
  backwardSeekOffset?: number | null;
  parentVolumeDiv: HTMLDivElement;
  volumeButton: HTMLButtonElement;
  skipIntroButton: HTMLButtonElement;
  nextEpisodeButton: HTMLButtonElement;
  volumeiOSButton: HTMLButtonElement;
  volumeControl: HTMLInputElement;
  primaryColor?: string | null;
  loader: any;
  bottomCenterDiv?: HTMLDivElement;
  spacer: HTMLDivElement;
  playbackRateButton?: HTMLButtonElement | null;
  castButton?: HTMLButtonElement;
  titleElement?: HTMLDivElement | null;
  debugAttribute?: boolean | null;
  /** Codec kept from dual-codec (H.264 + H.265) media, and why (utils/codecSelection.ts). */
  videoCodecChoice?: VideoCodecChoice | null;
  thumbnailUrlAttribute?: string | null;
  playbackId?: string | null;
  token?: string | null;
  defaultStreamType?: string | null;
  streamType?: string | null;
  defaultDuration?: string | null;
  defaultPlaybackId?: string | null;
  loadStartTime?: number;
  parentLiveTitleContainer?: HTMLDivElement;
  liveStreamDisplay?: HTMLButtonElement;
  mutationObserver?: MutationObserver;
  mutedAttribute?: boolean;
  hasAutoPlayAttribute?: boolean;
  bufferedRange: any;
  accentColor?: string | null;
  isiOS?: boolean;
  thumbnailUrlFinal?: string | null;
  shadowRoot!: ShadowRoot;
  prevButton!: HTMLButtonElement;
  nextButton!: HTMLButtonElement;
  private readonly playlistPanel?: HTMLDivElement;
  private playlistButton!: HTMLButtonElement;
  hideDefaultPlaylistPanel: boolean = false;
  playlistItems?: HTMLDivElement;
  externalPlaylistOpen: boolean = false;
  playlistSlot?: HTMLDivElement;
  /** Shadow overlay with named `slot` regions for custom buttons/UI (see SLOTS_DEVELOPER_GUIDE.md). */
  userSlotsOverlay!: HTMLElement;
  cartButton!: HTMLButtonElement;
  cartSidebar!: HTMLDivElement;
  isCartOpen: boolean = false;
  showPostPlayOverlay: boolean;
  cartGotoLink?: string;
  isSidebarHovered: boolean = false;
  private _initShoppableRequested: boolean = false;
  // Re-enter Picture-in-Picture after source switch if it was active
  _reenterPiPOnReady: boolean = false;

  // Track whether a hotspot is currently visible in the player
  isHotspotVisible: boolean = false;
  // Shoppable data container (defaults to empty config and products)
  cartData: { productSidebarConfig: ShoppableSidebarConfig; products: any[] } =
    {
      productSidebarConfig: {},
      products: [],
    };
  // Pending waitTillPause timeout (so we can set/clear it reliably)
  hotspotPauseTimeout: ReturnType<typeof setTimeout> | null = null;

  updatePlaylistControlsVisibility!: () => void;
  hasAutoClosedSidebar = false;
  _lastActiveProductEl: HTMLDivElement | null = null;
  customNext?: (ctx: any) => void;
  customPrev?: (ctx: any) => void;

  constructor() {
    super();

    this._readyState = 0;
    this.config = configHls;
    this.hls = null;
    this.video = documentObject.createElement("video");
    this.resolutionFlagPause = false;
    this.isLoading = false;
    this.isOnline = navigator.onLine;
    this.userSelectedLevel = null;
    this.isBufferFlushed = false;
    this.isBuffering = false;
    this.pauseAfterLoading = false;
    this.resolutionSwitching = false;
    this.disabledAllCaptions = false;
    this.wasManuallyPaused = false;
    this.video.controls = false;
    this.progressBarVisible = false;
    this.isError = false;
    this.cache = new Map();
    this.initialPlayClick = false;
    this.defaultPlaybackRate = "1";
    this.lastClickedPlaybackRateButton = null;
    this.playbackRates = [];
    this.isInitialLoad = true;
    this.videoEnded = false;
    this.pausedOnCasting = false;
    this.currentCastSession = null;
    this.castMediaDuration = null;
    this.currentSubtitleTrackIndex = -1;
    this.chapters = [];
    this._src = null;
    this.isMuted = false;
    this.previousChapter = null;
    this.retryButtonVisible = false;
    hideDefaultSubtitlesStyles(this);
    this.showPostPlayOverlay = Boolean(
      this.cartData.productSidebarConfig?.showPostPlayOverlay ?? false
    );
    this.wrapper = documentObject.createElement("div");
    this.wrapper.style.position = "relative";
    this.controlsContainer = documentObject.createElement("div");
    this.controlsContainer.className = "controlsContainer";
    this.leftControls = documentObject.createElement("div");
    this.leftControls.className = "leftControls";
    this.mobileControls = documentObject.createElement("div");
    this.mobileControls.className = "mobileControls";
    this.mobileControlButtonsBlock = documentObject.createElement("div");
    this.mobileControlButtonsBlock.className = "mobileControlsButtonsBlock";
    this.timeDisplay = documentObject.createElement("div");
    this.timeDisplay.className = "timeDisplay";
    this.subtitleMenu = documentObject.createElement("div");
    this.subtitleMenu.style.display = "none"; // Initially hide the subtitle menu
    this.ccButton = documentObject.createElement("button");
    this.ccButton.className = "ccButton";
    this.ccButton.innerHTML = CaptionIcon;

    this.castButton = documentObject.createElement("button");
    this.castButton.className = "castButton";
    this.castButton.innerHTML = ChromecastIcon;
    this.castButton.style.setProperty("--cast-button-display", "none");

    subtileButtonClickHandler(this);

    this.retryButton = documentObject.createElement("button");
    this.retryButton.innerHTML = `<svg width="25%" height="25%" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 6V2L7 7L12 12V8C15.31 8 18 10.69 18 14C18 17.31 15.31 20 12 20C8.69 20 6 17.31 6 14H4C4 18.42 7.58 22 12 22C16.42 22 20 18.42 20 14C20 9.58 16.42 6 12 6Z" fill="currentColor"/>
        </svg>`;
    this.retryButton.className = "retryButton";
    this.retryButton.style.position = "absolute";
    this.retryButton.style.top = "50%";
    this.retryButton.style.left = "50%";
    this.retryButton.style.transform = "translate(-50%, -50%)";
    this.retryButton.style.display = "none"; // Initially hide the retry button
    this.retryButton.style.background = "transparent";
    this.forwardRewindControlsWrapper = documentObject.createElement("div");
    this.forwardRewindControlsWrapper.className =
      "forwardRewindControlsWrapper";
    this.progressBarContainer = documentObject.createElement("div");
    this.progressBarContainer.className = "progressBarContainer";
    this.controlsContainer.appendChild(this.progressBarContainer);

    // Skip Intro button (initially hidden)
    this.skipIntroButton = documentObject.createElement("button");
    this.skipIntroButton.className = "skipIntroButton";
    this.skipIntroButton.textContent = "Skip intro";
    this.skipIntroButton.style.display = "none";
    this.controlsContainer.appendChild(this.skipIntroButton);

    // Next Episode button (initially hidden)
    this.nextEpisodeButton = documentObject.createElement("button");
    this.nextEpisodeButton.className = "nextEpisodeButton";
    this.nextEpisodeButton.textContent = "Next episode";
    this.nextEpisodeButton.style.display = "none";
    this.controlsContainer.appendChild(this.nextEpisodeButton);

    // Create a thumbnail Seeking div
    this.thumbnail = documentObject.createElement("div");
    this.thumbnail.className = "thumbnailSeeking";

    // Thumbnail seeking container
    this.thumbnailSeekingContainer = documentObject.createElement("div");
    this.thumbnailSeekingContainer.className = "thumbnailSeekingContainer";

    // create chapter Display element
    this.chapterDisplay = documentObject.createElement("div");
    this.chapterDisplay.className = "thumbnailChapterDisplay";

    // Create a seek bar
    this.progressBar = documentObject.createElement("input");
    this.progressBar.className = "progressBar";
    this.progressBar.type = "range";
    this.progressBar.min = "0";
    this.progressBar.value = "0";
    this.progressBar.step = "0.01";
    this.progressBarContainer.appendChild(this.progressBar);
    this.playPauseButton = documentObject.createElement("button");
    this.playPauseButton.style.zIndex = "1500"; // Higher than hotspot z-index (1200)
    this.playPauseButton.style.position = "absolute";
    this.playPauseButton.classList.add(
      "initialPlayBigButton",
      "initialplayPauseButtonStyle"
    );
    this.bottomRightDiv = documentObject.createElement("div");
    this.bottomRightDiv.className = "bottomRightContainer";
    this.resolutionMenuButton = documentObject.createElement("button");
    this.resolutionMenuButton.innerHTML = ResolutionIcon;
    this.resolutionMenuButton.className = "resolutionMenuButton";
    this.resolutionMenuButton.style.zIndex = "2px";
    this.bottomRightDiv.appendChild(this.resolutionMenuButton);
    this.resolutionMenu = documentObject.createElement("div");
    this.resolutionMenu.classList.add("resolution-menu");
    this.resolutionMenu.style.display = "none"; // Hide the menu by default
    this.bottomRightDiv.appendChild(this.resolutionMenu);
    this.video.textTracks.addEventListener(
      "addtrack",
      (event: { track: any }) => {
        const track = event.track as TextTrack;
        if (track.kind === "subtitles" || track.kind === "captions") {
          track.mode = "hidden"; // Hide browser's native subtitles

          const renderCue = () => {
            // hide-native-subtitles still flows text through fastpixsubtitlecue so
            // external UIs can render even while the built-in container stays empty.
            updateNativeSubtitleContainer(this, track);
            dispatchSubtitleCue(this, track);
          };
          track.addEventListener("cuechange", renderCue);
          // A cue already active before the first play (e.g. start-time) never
          // fires cuechange again, so render it once playback starts. Deferred
          // because `playing` fires before play() resolves and sets initialPlayClick.
          this.video.addEventListener("playing", () => {
            if (track.mode !== "disabled") setTimeout(renderCue, 0);
          });
        }
      }
    );

    this.wasPausedBeforeSwitch = false;
    this.audioMenuButton = documentObject.createElement("button");
    this.audioMenuButton.innerHTML = AudioIcon;
    this.audioMenuButton.className = "audioMenuButton";
    this.audioMenuButton.id = "audioMenuButton";
    this.audioMenuButton.style.zIndex = "2px";
    this.audioMenu = documentObject.createElement("div");
    this.audioMenu.style.display = "none";
    this.audioMenu.classList.add("audio-menu");

    this.bottomRightDiv.appendChild(this.audioMenuButton);
    this.audioMenuButton.appendChild(this.audioMenu);

    audioButtonClickHandler(this);

    this.subtitleContainer = documentObject.createElement("div");
    this.subtitleContainer.id = "subtitleContainer";
    this.subtitleContainer.classList.add("subtitle-container");
    this.videoOverLay = documentObject.createElement("div");
    this.videoOverLay.className = "video-overlay";
    this.wrapper.appendChild(this.video);
    this.wrapper.appendChild(this.videoOverLay);

    this.userSlotsOverlay = documentObject.createElement("div");
    this.userSlotsOverlay.className = "fastpix-user-slots";
    this.userSlotsOverlay.setAttribute("part", "user-slots");
    this.userSlotsOverlay.setAttribute("aria-hidden", "true");
    const userSlotNames = [
      "top-left",
      "top-center",
      "top-right",
      "center-left",
      "center-right",
      "bottom-left",
      "bottom-center",
      "bottom-right",
    ] as const;
    for (const slotName of userSlotNames) {
      const region = documentObject.createElement("div");
      region.className = `fastpix-slot-region fastpix-slot-${slotName}`;
      region.dataset.slot = slotName;
      const slotEl = documentObject.createElement("slot");
      slotEl.name = slotName;
      region.appendChild(slotEl);
      this.userSlotsOverlay.appendChild(region);
    }
    this.wrapper.appendChild(this.userSlotsOverlay);

    this.pipButton = documentObject.createElement("button");
    this.pipButton.className = "pipButton";
    this.pipButton.innerHTML = PipIcon;
    this.fullScreenButton = documentObject.createElement("button");
    this.fullScreenButton.className = "fullScreenButton";
    this.fullScreenButton.innerHTML = EnterFullScreenIcon; //may include svg in future
    this.fastForwardButton = documentObject.createElement("button");
    this.fastForwardButton.innerHTML = FastForwardIcon;
    this.fastForwardButton.id = "increaseTimeBtn";
    this.fastForwardButton.className = "increaseTimeBtn";
    this.rewindBackButton = documentObject.createElement("button");
    this.rewindBackButton.innerHTML = RewindIcon;
    this.rewindBackButton.id = "decreaseTimeBtn";
    this.rewindBackButton.className = "decreaseTimeBtn";
    fullScreenButtonClickHandler(this);
    this.playPauseButton.innerHTML = PlayIcon;
    this.parentVolumeDiv = documentObject.createElement("div");
    this.parentVolumeDiv.className = "parentVolumeDiv";
    this.parentVolumeDiv.style.zIndex = "1";
    this.volumeButton = documentObject.createElement("button");
    this.volumeButton.className = "volumeButton";
    this.volumeButton.innerHTML = VolumeHighIcon;
    this.volumeButton.style.display = "none"; // Assuming you're using Font Awesome for icon
    this.volumeiOSButton = documentObject.createElement("button");
    this.volumeiOSButton.className = "volumeiOSButton";
    VolumeButtonClickHandler(this);
    this.volumeControl = documentObject.createElement("input");
    this.volumeControl.className = "volumeControl";
    this.volumeControl.type = "range";
    this.volumeControl.min = "0";
    this.volumeControl.max = "1";
    this.volumeControl.step = "0.2";
    this.volumeControl.value = "1";
    this.volumeControl.style.display = "none";
    this.volumeControl.style.borderRadius = "0.313rem";

    //Picture-in-picture button click handler
    pipButtonClickHandler(this);

    document.addEventListener("fullscreenchange", () => {
      const isFullScreen = !!document.fullscreenElement;
      this.fullScreenButton.innerHTML = isFullScreen
        ? ExitFullScreenIcon
        : EnterFullScreenIcon;
    });

    this.loader = documentObject.createElement("div");
    this.loader.className = "spinner";
    this.loader.style.position = "absolute";
    this.loader.style.bottom = "50%";
    this.loader.style.left = "50%";
    this.loader.style.marginLeft = "-20px";
    this.loader.style.marginTop = "-20px";
    this.loader.style.display = "none";
    this.bottomCenterDiv = documentObject.createElement("div");
    this.bottomCenterDiv.className = "bottomCenterDiv";
    this.spacer = documentObject.createElement("div");
    this.spacer.className = "spacer";
    this.wrapper.className = "parent";
    this.controlsContainer.appendChild(this.leftControls);
    this.controlsContainer.appendChild(this.bottomCenterDiv);
    this.controlsContainer.appendChild(this.playPauseButton);
    this.controlsContainer.appendChild(this.bottomRightDiv);
    this.wrapper.appendChild(this.loader);
    this.wrapper.appendChild(this.controlsContainer);

    this.wrapper.appendChild(this.subtitleContainer);

    this.cartButton = documentObject.createElement("button");
    this.cartButton.className = "cartButton";
    this.cartButton.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24"><path d="M7 18c-1.104 0-2 .896-2 2s.896 2 2 2 2-.896 2-2-.896-2-2-2zm10 0c-1.104 0-2 .896-2 2s.896 2 2 2 2-.896 2-2-.896-2-2-2zM7.334 16h9.332c.822 0 1.542-.502 1.847-1.264l3.479-8.12A1 1 0 0 0 21 5H5.21l-.94-2.342A1 1 0 0 0 3.333 2H1a1 1 0 1 0 0 2h1.333l3.6 8.982-1.35 2.44C3.52 16.14 4.477 18 6 18h12a1 1 0 1 0 0-2H7.334z"/></svg>`;
    this.cartButton.style.position = "absolute";
    this.cartButton.style.top = "16px";
    this.cartButton.style.right = "16px";
    this.cartButton.style.zIndex = "1600";
    this.cartButton.style.background = "#fff";
    this.cartButton.style.borderRadius = "50%";
    this.cartButton.style.boxShadow = "0 2px 8px rgba(0,0,0,0.10)";
    this.cartButton.style.width = "40px";
    this.cartButton.style.height = "40px";
    this.cartButton.style.display = "flex";
    this.cartButton.style.alignItems = "center";
    this.cartButton.style.justifyContent = "center";
    this.cartButton.style.border = "none";
    this.cartButton.style.cursor = "pointer";
    this.cartButton.style.opacity = "0.6";
    this.cartGotoLink = this.getAttribute("product-link") || undefined;
    this.cartButton.onclick = (e) => {
      e.stopPropagation();
      if (this.getAttribute("theme") === "shoppable-shorts") {
        const goto = this.cartGotoLink || "https://www.fastpix.io";
        window.open(goto, "_blank", "noopener,noreferrer");
        return;
      }
      if (this.getAttribute("theme") === "shoppable-video-player") {
        if (this.isCartOpen) {
          this.closeCartSidebar();
        } else {
          this.openCartSidebar();
        }
      }
    };
  }
  get readyState() {
    return this._readyState;
  }

  get currentTime() {
    let x = this.video ? this.video.currentTime : 0;
    return x;
  }

  get buffered() {
    let buffered = this.video ? this.video.buffered : 0;
    return buffered;
  }

  get duration() {
    let duration = this.video ? this.video.duration : 0;
    return duration;
  }

  get paused() {
    return this.video ? this.video.paused : true;
  }

  get ended() {
    return this.video ? this.video.ended : false;
  }

  get volume() {
    return this.video ? this.video.volume : 1;
  }

  get muted() {
    return this.video ? this.video.muted : false;
  }

  set muted(value: boolean) {
    if (!this.video) return;
    const v = !!value;
    this.video.muted = v;
    if (v) {
      this.setAttribute("muted", "");
      this.mutedAttribute = true;
    } else {
      this.removeAttribute("muted");
      this.mutedAttribute = false;
    }
    if (isChromecastConnected()) {
      syncVolumeWithChromecast(this.video.volume, v);
    }
  }

  get seeking() {
    return this.video ? this.video.seeking : false;
  }

  get src() {
    return this._src;
  }

  set src(value: string | null) {
    this._src = value;
    if (this.video) {
      this.video.src = (value as string) || "";
    }
  }

  get currentSrc() {
    return this.src ?? "Default src";
  }

  get networkState() {
    return this.video ? this.video.networkState : 0;
  }

  get error() {
    return this.video ? this.video.error : null;
  }

  get videoWidth() {
    const videoWidth = this.video.offsetWidth;
    return this.video ? videoWidth : 0;
  }

  get videoHeight() {
    const videoHeight = this.video.offsetHeight;
    return this.video ? videoHeight : 0;
  }

  get playbackRate() {
    // A seek hold parks the element at rate 0; report the viewer's rate.
    return this.video ? getEffectivePlaybackRate(this) : 1;
  }

  get controls() {
    return this.video ? this.video.controls : false;
  }

  get poster() {
    if (!this.video) return "";
    // A signed thumbnail is shown from a downloaded copy (a blob: URL, see
    // customizeThumbnail): report the address it came from.
    const self = this as any;
    if (self.__fpPosterBlobUrl && this.video.poster === self.__fpPosterBlobUrl)
      return self.__fpPosterSourceUrl ?? "";
    return this.video.poster;
  }

  get autoplay() {
    const autoPlay = this.hasAttribute("auto-play");
    return this.video ? autoPlay : false;
  }

  set autoplay(value: boolean) {
    const v = !!value;
    if (v) {
      this.setAttribute("auto-play", "");
      this.hasAutoPlayAttribute = true;
    } else {
      this.removeAttribute("auto-play");
      this.hasAutoPlayAttribute = false;
    }
    if (this.video) this.video.autoplay = v;
  }

  get loop() {
    const loop = this.hasAttribute("loop");
    return this.video ? loop : false;
  }

  set loop(value: boolean) {
    const v = !!value;
    if (v) {
      this.setAttribute("loop", "");
      this.loopAttribute = true;
      this.loopEnabled = true;
    } else {
      this.removeAttribute("loop");
      this.loopAttribute = false;
      this.loopEnabled = false;
    }
    if (this.video) this.video.loop = v;
  }

  play() {
    return this.video?.play?.() ?? Promise.reject(new Error("Video not ready"));
  }

  pause() {
    this.video?.pause?.();
  }

  mute() {
    if (!this.video) return;
    this.setAttribute("muted", "");
    this.mutedAttribute = true;
    this.video.muted = true;
    if (isChromecastConnected()) {
      syncVolumeWithChromecast(this.video.volume, true);
    }
  }

  unmute() {
    if (!this.video) return;
    this.removeAttribute("muted");
    this.mutedAttribute = false;
    this.video.muted = false;
    this.video.volume = 1;
    if (isChromecastConnected()) {
      syncVolumeWithChromecast(1, false);
    }
  }

  enableAutoplay() {
    this.setAttribute("auto-play", "");
    this.hasAutoPlayAttribute = true;
    if (this.video) this.video.autoplay = true;
  }

  disableAutoplay() {
    this.removeAttribute("auto-play");
    this.hasAutoPlayAttribute = false;
    if (this.video) this.video.autoplay = false;
  }

  enableLoop() {
    if (!this.video) return;
    this.setAttribute("loop", "");
    this.loopAttribute = true;
    this.loopEnabled = true;
    this.video.loop = true;
  }

  disableLoop() {
    if (!this.video) return;
    this.removeAttribute("loop");
    this.loopAttribute = false;
    this.loopEnabled = false;
    this.video.loop = false;
  }

  addChapters(chapters: any[]) {
    chapters.sort(
      (a: { startTime: number }, b: { startTime: number }) =>
        a.startTime - b.startTime
    );

    chapters.forEach((chapter: { endTime: undefined }, index: number) => {
      chapter.endTime ??=
        index < chapters.length - 1
          ? chapters[index + 1].startTime
          : this.video.duration;
    });

    this.chapters = chapters;
    updateChapterMarkers(this);
  }

  /**
   * Public API: Receive shoppable video data (like addChapters but for products).
   * This merges config with existing defaults and replaces products when provided.
   * It updates internal flags, repopulates the sidebar if it exists, and emits an event.
   */
  public addShoppableData(shoppable: {
    productSidebarConfig?: ShoppableSidebarConfig | null;
    products?: any[] | null;
  }) {
    if (!shoppable || typeof shoppable !== "object") {
      console.warn("addShoppableData: invalid payload");
      return;
    }

    // Merge config without overriding unspecified keys
    const nextConfig: ShoppableSidebarConfig = {
      ...this.cartData?.productSidebarConfig,
      ...shoppable.productSidebarConfig,
    };

    // Replace products only if provided
    const nextProducts = Array.isArray(shoppable.products)
      ? shoppable.products
      : (this.cartData?.products ?? []);

    this.cartData = {
      productSidebarConfig: nextConfig,
      products: nextProducts,
    };

    // Update flags driven by config
    this.showPostPlayOverlay = Boolean(
      this.cartData.productSidebarConfig?.showPostPlayOverlay
    );

    // Initialize shoppable UI if appropriate and not yet initialized
    const theme = this.getAttribute ? this.getAttribute("theme") : null;
    if (
      (theme === "shoppable-video-player" || theme === "shoppable-shorts") &&
      !this._initShoppableRequested
    ) {
      initializeShoppable(this);
    }

    // Refresh UI (non-destructive): repopulate products list if sidebar exists
    if (this.cartSidebar) {
      populateSidebarProducts(this);
    }

    // Notify listeners (analytics/integrators)
    this.dispatchEvent(
      new CustomEvent("shoppabledatachange", { detail: this.cartData })
    );
  }

  activeChapter() {
    const currentTime = this.video.currentTime;
    const activeChapter = this.chapters.find(
      (chapter: { startTime: number; endTime: any }) => {
        return (
          currentTime >= chapter.startTime &&
          currentTime < (chapter.endTime ?? Infinity)
        );
      }
    );

    const chapterInfo = activeChapter
      ? {
          startTime: activeChapter.startTime,
          endTime: activeChapter.endTime,
          value: activeChapter.value,
        }
      : null;

    if (
      (!this.previousChapter && chapterInfo) ||
      (this.previousChapter &&
        chapterInfo &&
        (this.previousChapter.startTime !== chapterInfo.startTime ||
          this.previousChapter.endTime !== chapterInfo.endTime ||
          this.previousChapter.value !== chapterInfo.value))
    ) {
      this.previousChapter = chapterInfo;
      this.dispatchEvent(new Event("chapterchange"));
    }

    return chapterInfo;
  }

  convertChaptersToPlayerFormat(chaptersObj: any): [] {
    return chaptersObj.chapters.map((chapter: any) => {
      const startTime = timeToSeconds(chapter.startTime);
      const endTime = chapter.endTime
        ? timeToSeconds(chapter.endTime)
        : undefined;
      return {
        startTime,
        endTime,
        value: chapter.title,
        summary: chapter.summary,
      };
    });
  }

  convertOpenAIChapters(openAIChapters: any[]) {
    return openAIChapters.map((chapter: { start: string; title: any }) => {
      const timeParts = chapter.start.split(":");
      const startTime =
        Number.parseInt(timeParts[0]) * 3600 +
        Number.parseInt(timeParts[1]) * 60 +
        Number.parseInt(timeParts[2]);
      return {
        startTime: startTime,
        value: chapter.title,
      };
    });
  }

  /**
   * Add a playlist JSON array (each item must have playbackId)
   */
  addPlaylist(playlistJson: any[]) {
    if (!Array.isArray(playlistJson)) return console.warn("Invalid playlist");

    // Normalize and set playlist
    this.playlist = normalizePlaylistInput(playlistJson);

    // Decide initial index using default-playback-id if provided; fallback to first item
    this.currentIndex = computeInitialIndexForPlaylist(this);

    // Apply per-item overlay attributes for initially selected item
    try {
      const current = this.playlist[this.currentIndex] ?? {};
      const sStart =
        current?.skipIntroStart == null
          ? Number.NaN
          : Number.parseFloat(current.skipIntroStart);
      const sEnd =
        current?.skipIntroEnd == null
          ? Number.NaN
          : Number.parseFloat(current.skipIntroEnd);
      const nextEp =
        current?.nextEpisodeOverlay == null
          ? Number.NaN
          : Number.parseFloat(current.nextEpisodeOverlay);

      // Clear prior attributes
      this.removeAttribute("skip-intro-start");
      this.removeAttribute("skip-intro-end");
      this.removeAttribute("next-episode-button-overlay");

      if (Number.isFinite(sStart)) {
        this.setAttribute("skip-intro-start", String(sStart));
        (this as any).skipIntroStart = sStart;
      } else {
        (this as any).skipIntroStart = null;
      }

      if (Number.isFinite(sEnd)) {
        this.setAttribute("skip-intro-end", String(sEnd));
        (this as any).skipIntroEnd = sEnd;
      } else {
        (this as any).skipIntroEnd = null;
      }

      if (Number.isFinite(nextEp)) {
        this.setAttribute("next-episode-button-overlay", String(nextEp));
        (this as any).nextEpisodeOverlayStart = nextEp;
      } else {
        (this as any).nextEpisodeOverlayStart = null;
      }
    } catch {}

    if (typeof this.updatePlaylistControlsVisibility === "function") {
      this.updatePlaylistControlsVisibility();
    }

    // Handle play button visibility based on CSS variable and auto-play settings
    updateInitialPlayButtonVisibility(this);

    // Load with per-episode options and refresh default panel selection
    loadCurrentPlaylistItemAndRender(this);
  }

  /**
   * Go to the next video in the playlist
   */
  next() {
    if (this.currentIndex < this.playlist.length - 1) {
      this.currentIndex++;
      switchToPlaylistItem(this, this.playlist[this.currentIndex]);
    } else {
      console.info("End of playlist");
    }
    this.hasAutoClosedSidebar = false;
  }

  /**
   * Go to the previous video in the playlist
   */
  previous() {
    if (this.currentIndex > 0) {
      this.currentIndex--;
      switchToPlaylistItem(this, this.playlist[this.currentIndex]);
    } else {
      console.info("Start of playlist");
    }
    this.hasAutoClosedSidebar = false;
  }

  /**
   * Load video by new playbackId (without reloading page)
   */
  async loadByPlaybackId(
    playbackId: string,
    options?: {
      token?: string;
      drmToken?: string;
      customDomain?: string;
      emitPlaybackChange?: boolean; // fire playbackidchange only when true (e.g., user clicks)
    }
  ) {
    // Unconditionally clear subtitle UI before switching sources
    try {
      if (this.subtitleContainer) {
        this.subtitleContainer.innerHTML = "";
        this.subtitleContainer.classList.remove("contained");
      }
      const tracks: any[] = Array.from(this.video?.textTracks ?? []);
      tracks.forEach((t) => (t.mode = "disabled"));
      if (this.subtitleMenu) this.subtitleMenu.style.display = "none";
      this.currentSubtitleTrackIndex = -1;
    } catch {}

    this.playbackId = playbackId;

    // Apply per-episode options to context (JSON takes priority)
    if (options?.token) this.token = options.token;
    if (options?.drmToken) this.drmToken = options.drmToken;
    if (options?.customDomain)
      this.setAttribute("custom-domain", options.customDomain);

    const customDomain =
      options?.customDomain || this.getAttribute("custom-domain");
    let playbackUrlFinal: string | null = null;
    const isSupportedStream =
      this.streamType === "on-demand" || this.streamType === "live-stream";
    if (isSupportedStream) {
      playbackUrlFinal = customDomain
        ? `https://stream.${customDomain}`
        : "https://stream.fastpix.com";
    }

    if (options?.drmToken) {
      DrmSetup(this);
    }

    await setStreamUrl(
      this,
      playbackId,
      options?.token ?? this.token ?? null,
      playbackUrlFinal ?? undefined,
      this.streamType ?? null
    );

    this._src = getSRC();

    // No `video.src = this._src` here: setStreamUrl → initializeHLS already
    // attached hls.js (MSE) or, on native-HLS browsers, set video.src itself.
    // Overwriting it with the .m3u8 URL detached hls.js's MediaSource while
    // hls.js kept downloading into it (double network + buffer memory), and
    // cancelled any pending play().
    this.video.addEventListener(
      "canplay",
      () => {
        if (isDurationAvailable(this)) hideLoader(this);
        // Bring controls back when ready
        if (this.controlsContainer) {
          this.controlsContainer.style.setProperty("--controls", "flex");
        }
        // Re-enter PiP if previously active
        try {
          if (
            this._reenterPiPOnReady &&
            !(document as any).pictureInPictureElement
          ) {
            this.video?.requestPictureInPicture?.().catch(() => {});
          }
        } finally {
          this._reenterPiPOnReady = false;
        }
        // Allow error UI again after first ready
        this.suppressErrorUntilReady = false;

        toggleVideoPlayback(
          this,
          this.playbackId ?? "",
          this.thumbnailUrlFinal ?? "",
          this.streamType ?? ""
        );

        // Keep default playlist panel selection in sync with active playback
        if (
          !this.hideDefaultPlaylistPanel &&
          typeof renderPlaylistPanel === "function" &&
          this.playlistPanel
        ) {
          renderPlaylistPanel(this);
        }
      },
      { once: true }
    );

    // After load – only emit on explicit user actions
    if (options?.emitPlaybackChange) {
      this.dispatchEvent(
        new CustomEvent("playbackidchange", {
          detail: {
            playbackId,
            isFromPlaylist: this.playlist.length > 0,
            currentIndex: this.currentIndex,
            totalItems: this.playlist.length,
            status: "ready",
          },
        })
      );
    }
  }

  /**
   * Select and load an episode by playbackId (for external use)
   */
  public selectEpisodeByPlaybackId(playbackId: string) {
    const index = this.playlist.findIndex(
      (item: any) => item.playbackId === playbackId
    );
    if (index === -1) {
      console.warn("PlaybackId not found in current playlist");
      this.hasAutoClosedSidebar = false;
      return;
    }

    this.currentIndex = index; // 🧠 update the internal pointer
    const item = this.playlist[this.currentIndex];

    // Apply per-item overlays as attributes for the selected item
    applyPlaylistItemOverlays(this, item);

    this.loadByPlaybackId(playbackId, {
      token: item.token,
      drmToken: item.drmToken,
      customDomain: item.customDomain,
      emitPlaybackChange: true, // fire event only on user-initiated selection
    });

    // Update playlist panel to reflect the new active item
    if (
      !this.hideDefaultPlaylistPanel &&
      typeof renderPlaylistPanel === "function" &&
      this.playlistPanel
    ) {
      renderPlaylistPanel(this);
    }

    // If using external panel, automatically close it after selection
    closeExternalPlaylistPanel(this);
    this.hasAutoClosedSidebar = false;
  }

  handleVideoEvent(event: { type: string }) {
    // Rate changes made by the seek hold are internal, not a speed change.
    if (event.type === "ratechange" && !shouldForwardRateChange(this)) return;
    this.dispatchEvent(
      new CustomEvent(event.type, {
        detail: event,
        bubbles: true,
        composed: true,
      })
    );
  }

  onFragmentParsed(data: { frag: { sn: any; level: any } }) {
    if (data.frag && this.debugAttribute) {
      console.log(
        `Parsed fragment details: ${data.frag.sn}, level: ${data.frag.level}`
      );
    }
  }

  updateEpisodeControls() {
    if (
      this.episodeType === "episodic" &&
      this.episodes &&
      this.currentEpisodeIndex !== undefined
    ) {
      // Show episode controls
      this.episodeControlsContainer!.style.display = "inline-flex";
      this.episodeControlsContainer!.style.alignItems = "center";
      this.episodeControlsContainer!.style.gap = "8px";
      this.episodeControlsContainer!.style.marginLeft = "12px";

      // Update button states based on current episode index
      const isFirstEpisode = this.currentEpisodeIndex === 0;
      const isLastEpisode =
        this.currentEpisodeIndex === this.episodes.length - 1;

      // Disable prev button if it's the first episode
      this.prevEpisodeButton!.disabled = isFirstEpisode;
      // Disable next button if it's the last episode
      this.nextEpisodeButton.disabled = isLastEpisode;

      // Update button styles based on disabled state
      this.prevEpisodeButton!.style.opacity = isFirstEpisode ? "0.5" : "1";
      this.nextEpisodeButton.style.opacity = isLastEpisode ? "0.5" : "1";
    } else {
      // Hide episode controls for standalone content
      this.episodeControlsContainer!.style.display = "none";
    }
  }

  // Lightweight teardown before switching sources (keeps element alive)
  destroy(): void {
    try {
      teardownHlsWindowNetworkListeners(this);

      // Close menus/UI to prevent overlap
      try {
        hideMenus(this);
      } catch {}

      // Cancel timers
      if (this.hotspotPauseTimeout) {
        clearTimeout(this.hotspotPauseTimeout);
        this.hotspotPauseTimeout = null;
      }

      // Exit PiP but mark to re-enter on ready
      try {
        if ((document as any).pictureInPictureElement) {
          this._reenterPiPOnReady = true;
          (document as any).exitPictureInPicture?.();
        }
      } catch {}

      // Pause and release current media
      try {
        this.video?.pause?.();
        // Keep src; loadByPlaybackId will replace it
      } catch {}

      // Recreate HLS to avoid stale state
      try {
        this.hls?.destroy?.();
        if (this.video.fp) {
          this.video.fp.destroy();
        }
        const HlsCtor = getHlsConstructor();
        this.config = {
          ...this.config,
          ...streamTypeHlsOverrides(this.streamType),
        };
        this.hls = new HlsCtor(this.config);
        hlsListeners(this);
      } catch {}
    } catch {}
  }

  seekForward(seconds: number) {
    adjustCurrentTimeBy(this, seconds);
  }

  seekBackward(seconds: number) {
    adjustCurrentTimeBy(this, -seconds);
  }

  async connectedCallback() {
    const customDomain = this.getAttribute("custom-domain");

    receiveAttributes(this);
    applyMenuTheme(this);
    await ensureHlsRuntime(this);

    if (
      this.hasAttribute("auto-play") ||
      this.hasAttribute("autoplay-shorts") ||
      this.hasAttribute("loop-next")
    ) {
      this.controlsContainer?.style.setProperty(
        "--initial-play-button",
        "none"
      );
    }

    // style
    this.customStyle = documentObject.createElement("style");
    this.customStyle.innerHTML = skeleton;

    updateTimeDisplay(this);

    fastForwardRewindButtonClickHandler(this);

    // setup playback stream
    const setupStream = async () => {
      // Skip initial stream setup if a playlist is present or no playback-id yet (JSON/consumer will drive first load)
      if (
        !this.playbackId ||
        (Array.isArray(this.playlist) && this.playlist.length > 0)
      ) {
        // Avoid flashing error screen while waiting for playlist-driven first load
        this.suppressErrorUntilReady = true;
        return;
      }
      if (
        this.hasAttribute("auto-play") ||
        this.hasAttribute("autoplay-shorts") ||
        this.hasAttribute("loop-next")
      ) {
        showLoader(this);
      }
      let playbackUrlFinal: string | null = null; // Ensuring proper type
      if (
        this.streamType === "on-demand" ||
        this.streamType === "live-stream"
      ) {
        playbackUrlFinal = customDomain
          ? `https://stream.${customDomain}`
          : "https://stream.fastpix.com";
      }

      let isDrm = false;

      if (this.drmToken) {
        isDrm = true;
      }

      if (isDrm) {
        DrmSetup(this);
      }

      await setStreamUrl(
        this,
        this.playbackId ?? null, // Ensure it's either a string or null
        this.token ?? null, // Ensure it's either a string or null
        playbackUrlFinal ?? undefined, // Explicitly allow undefined
        this.streamType ?? null // Ensure it's either a string or null
      );
      this._src = getSRC();
      const isSafari = /^((?!chrome|android).)*safari/i.test(
        navigator.userAgent
      );
      if (!isSafari) {
        loadCastAPI();
        if (this.castButton?.innerHTML?.trim()) {
          setupChromecast(this.castButton, this.video, this._src ?? "", this); // Initialize Chromecast functionality
        }
      }
    };

    // initialize stream based on lazy loading enabled
    initializeLazyLoadStream(this, setupStream);

    // Iterate through each event in the `videoEvents` array
    videoEvents.forEach((event: any) => {
      // Add an event listener to the video element for the current event
      // Bind `this` to ensure that the `handleVideoEvent` method retains
      // the correct context of the class instance when the event is triggered
      this.video.addEventListener(event, this.handleVideoEvent.bind(this));
    });

    videoListeners(this);
    updateTimeDisplay(this);
    WindowEvents(this);
    configureForiOS(this);
    fullScreenChangeHandler(this);

    this.playPauseButton.addEventListener("click", () => {
      this.videoEnded = false;
      hideMenus(this);
      toggleVideoPlayback(
        this,
        this.playbackId ?? "",
        this.thumbnailUrlFinal ?? "",
        this.streamType ?? ""
      );
    });

    // Next episode click
    if (this.nextEpisodeButton) {
      this.nextEpisodeButton.addEventListener("click", () => {
        try {
          if (typeof (this as any).customNext === "function") {
            (this as any).customNext.call(this, this);
            return;
          } else {
            this.next();
          }
        } catch (err) {
          console.error(
            "customNext handler threw an error; falling back to default next()",
            err
          );
        }
        this.next();
      });
    }

    // Add a global click handler to ensure play/pause button always works
    this.wrapper.addEventListener(
      "click",
      (e) => {
        // If clicking on play/pause button, ensure it takes priority
        if (
          e.target === this.playPauseButton ||
          this.playPauseButton.contains(e.target as Node)
        ) {
          e.stopImmediatePropagation();
          this.videoEnded = false;
          hideMenus(this);
          toggleVideoPlayback(
            this,
            this.playbackId ?? "",
            this.thumbnailUrlFinal ?? "",
            this.streamType ?? ""
          );
        }
      },
      true
    ); // Use capture phase to handle before other handlers

    const width = "100%";
    const height = "100%";
    this.loadStartTime = performance.now();

    if (this.hasAttribute("autoplay-shorts")) {
      this.video.load();
      this.video.addEventListener(
        "canplay",
        () => {
          toggleVideoPlayback(
            this,
            this.playbackId ?? "",
            this.thumbnailUrlFinal ?? "",
            this.streamType ?? ""
          );
        },
        { once: true }
      );
    }

    setupPlaybackRates(this);

    this.playbackRateButton = documentObject.createElement("button");
    this.playbackRateButton.textContent = `${this.defaultPlaybackRate}x`;
    this.playbackRateButton.className = "playbackRateButtonInitial";

    this.playlistButton = documentObject.createElement("button");
    this.playlistButton.innerHTML = PlaylistIcon;
    this.playlistButton.className = "playlistButton";

    setupPlaylistPanel(this);

    // playbackRateButton click handler
    playbackRateButtonClickHandler(this);

    this.bottomRightDiv.appendChild(this.playlistButton);
    this.bottomRightDiv.appendChild(this.ccButton);
    this.bottomRightDiv.appendChild(this.playbackRateButton);
    if (this.castButton?.innerHTML?.trim()) {
      this.bottomRightDiv.appendChild(this.castButton);
    }
    this.bottomRightDiv.appendChild(this.pipButton);
    this.bottomRightDiv.appendChild(this.fullScreenButton);
    this.bottomRightDiv.appendChild(this.subtitleMenu);
    if (this.playbackRateDiv) {
      this.bottomRightDiv.appendChild(this.playbackRateDiv);
    }

    playlistButtonClickHandler(this);

    // Respond to external playlist toggle events: close other menus and open slot
    try {
      this.addEventListener("playlisttoggle", (evt: any) => {
        const open = !!evt?.detail?.open;
        // Only handle external playlist scenario
        if (!this.hideDefaultPlaylistPanel) return;
        try {
          // Close any open menus (rate, audio, subs, resolution)
          hideMenus(this);
        } catch {}
        // Reflect state and toggle slot interactivity/visibility
        this.externalPlaylistOpen = open;
        const children: Element[] = this.playlistSlot
          ? Array.from(this.playlistSlot.children)
          : [];
        children.forEach(
          (child) =>
            ((child as HTMLElement).style.pointerEvents = open
              ? "auto"
              : "none")
        );
        if (this.playlistSlot && (this.playlistSlot as HTMLElement).style) {
          this.playlistSlot.style.opacity = open ? "1" : "0";
          this.playlistSlot.style.transition = "opacity 0.9s ease";
        }
      });
    } catch {}

    // start-time attribute
    const startTime = Number.parseFloat(this.startTimeAttribute) || 0;
    this.video.currentTime = startTime;

    this.wrapper.style.width = width;
    this.wrapper.style.height = height;
    this.wrapper.style.position = "relative";
    this.video.style.display = "flex";
    this.video.style.alignItems = "center";
    this.video.style.justifyContent = "center";

    // customize thumbnail, poster and placeholder
    customizeThumbnail(this);

    // Create a parent container for the title and live tag
    this.parentLiveTitleContainer = documentObject.createElement("div");
    this.parentLiveTitleContainer.className = "parentTextContainer";
    this.titleElement = documentObject.createElement("div");
    this.liveStreamDisplay = documentObject.createElement("button");

    // handle parent live title container
    handleTitleContainer(this);

    this.controlsContainer.appendChild(this.parentLiveTitleContainer);

    // data
    initializeAnalytics(this, this.video, this.hls, getHlsConstructor());

    this.video.loop = !!this.loopAttribute;

    this.bufferedRange = documentObject.createElement("div");
    this.bufferedRange.style.position = "absolute";
    this.bufferedRange.style.top = "0";
    this.bufferedRange.style.left = "0";
    this.bufferedRange.style.height = "100%";
    this.bufferedRange.style.width = "0";

    this.progressBar.appendChild(this.bufferedRange);
    this.parentVolumeDiv.appendChild(this.volumeButton);
    this.parentVolumeDiv.appendChild(this.volumeControl);

    // user interactions
    KeyBoardInputManager(this);

    // restore volume settings
    restoreVolumeSettings(this);
    // initialize playlist controls via helper (uses context instead of this)
    initPlaylistControls(this);
    PlaylistNextButtonClickHandler(this);
    PlaylistPrevButtonClickHandler(this);

    // Keep layout in sync when host toggles CSS variables or episodes change
    try {
      // Recompute visibility when playback changes (index moves)
      this.addEventListener("playbackidchange", () => {
        if (typeof this.updatePlaylistControlsVisibility === "function") {
          this.updatePlaylistControlsVisibility();
        }
      });
      // Watch for inline style changes (CSS vars) and recompute
      if (!this.mutationObserver) {
        this.mutationObserver = new MutationObserver((mutations) => {
          for (const m of mutations) {
            if (m.type === "attributes" && m.attributeName === "style") {
              if (typeof this.updatePlaylistControlsVisibility === "function") {
                this.updatePlaylistControlsVisibility();
              }
            }
          }
        });
        this.mutationObserver.observe(this, {
          attributes: true,
          attributeFilter: ["style"],
        });
      }
    } catch {}

    // Initialize shoppable UI if theme is set
    const theme = this.getAttribute ? this.getAttribute("theme") : null;
    if (theme === "shoppable-video-player" || theme === "shoppable-shorts") {
      initializeShoppable(this);

      // Ensure cart button is visible for shoppable-shorts
      if (theme === "shoppable-shorts") {
        setTimeout(() => {
          requestAnimationFrame(() => this.ensureShoppableShortsCartButton());
        }, 100);
      }
    }
  }

  disconnectedCallback() {
    (this as any).playerResizeObserver?.disconnect();
    teardownHlsWindowNetworkListeners(this);
    this.hls?.destroy();
    if (this.video.fp) {
      this.video.fp.destroy();
    }
  }

  static get observedAttributes() {
    return ["theme", "menu-theme"];
  }

  attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null
  ) {
    if (name === "menu-theme") applyMenuTheme(this);
    if (
      name === "theme" &&
      newValue &&
      (newValue === "shoppable-video-player" || newValue === "shoppable-shorts")
    ) {
      // Re-initialize shoppable when theme changes
      this._initShoppableRequested = false;
      initializeShoppable(this);
    }
  }

  // Helper methods
  openCartSidebar = () => {
    // Close any open menus before opening the cart sidebar
    try {
      if (
        this.playbackRateDiv &&
        this.playbackRateDiv.style?.display !== "none"
      ) {
        this.playbackRateDiv.style.display = "none";
      }
      if (
        this.resolutionMenu &&
        this.resolutionMenu.style?.display !== "none"
      ) {
        this.resolutionMenu.style.display = "none";
      }
      if (this.subtitleMenu && this.subtitleMenu.style?.display !== "none") {
        this.subtitleMenu.style.display = "none";
      }
      if (this.audioMenu && this.audioMenu.style?.display !== "none") {
        this.audioMenu.style.display = "none";
      }
    } catch (e) {
      console.error("Failed to open cart sidebar:", e);
    }
    if (!this.cartSidebar) return;
    this.cartSidebar.style.display = "flex";
    // Force a reflow so the width transition animates from the collapsed state.
    this.cartSidebar.getBoundingClientRect();
    this.cartSidebar.style.width = "var(--shoppable-sidebar-width)";
    this.isCartOpen = true;
    this.cartButton.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24"><path d="M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7A1 1 0 0 0 5.7 7.11L10.59 12l-4.89 4.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4z"/></svg>`;
    this.progressBar.classList.add("cartSidebarOpen-progress-bar");
    this.bottomRightDiv.classList.add("cartSidebarOpen-bottom-right-div");
    this.dispatchEvent(
      new CustomEvent("productBarMax", { detail: { opened: true } })
    );
    resizeVideoWidth(this); // re-apply visibility
  };

  closeCartSidebar = () => {
    const wasOpen = this.isCartOpen;
    if (!this.cartSidebar) return;

    this.cartSidebar.style.width = "0";
    this.cartSidebar.style.display = "none";
    this.isCartOpen = false;
    this.cartButton.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24"><path d="M7 18c-1.104 0-2 .896-2 2s.896 2 2 2 2-.896 2-2-.896-2-2-2zm10 0c-1.104 0-2 .896-2 2s.896 2 2 2 2-.896 2-2-.896-2-2-2zM7.334 16h9.332c.822 0 1.542-.502 1.847-1.264l3.479-8.12A1 1 0 0 0 21 5H5.21l-.94-2.342A1 1 0 0 0 3.333 2H1a1 1 0 1 0 0 2h1.333l3.6 8.982-1.35 2.44C3.52 16.14 4.477 18 6 18h12a1 1 0 1 0 0-2H7.334z"/></svg>`;
    this.progressBar.classList.remove("cartSidebarOpen-progress-bar");
    this.bottomRightDiv.classList.remove("cartSidebarOpen-bottom-right-div");

    // Clear the right property when sidebar is closed
    if (this.bottomRightDiv) {
      this.bottomRightDiv.style.right = "";
    }

    this.dispatchEvent(
      new CustomEvent("productBarMin", { detail: { opened: false } })
    );
    resizeVideoWidth(this); // restore time/volume

    if (wasOpen) {
      this.triggerCartIconDance();
    }
  };

  // Debug method to force show cart button
  showCartButton = () => {
    if (this.cartButton) {
      this.cartButton.style.display = "flex";
      this.cartButton.style.visibility = "visible";
      this.cartButton.style.opacity = "1";
    }
  };

  // Method to ensure cart button is visible for shoppable-shorts
  ensureShoppableShortsCartButton = () => {
    const theme = this.getAttribute ? this.getAttribute("theme") : null;
    if (theme === "shoppable-shorts" && this.cartButton) {
      this.cartButton.style.display = "flex";
      this.cartButton.style.visibility = "visible";
      this.cartButton.style.opacity = "1";
      this.cartButton.style.position = "absolute";
      this.cartButton.style.top = "16px";
      this.cartButton.style.right = "16px";
      this.cartButton.style.zIndex = "1600";
    }
  };

  /** Shoppable: brief cart icon animation (see `.cart-dance` in injected styles). */
  triggerCartIconDance = () => {
    const btn = this.cartButton;
    if (!btn) return;
    try {
      btn.classList.remove("cart-dance");
      // Force a reflow so re-adding the class restarts the animation.
      btn.getBoundingClientRect();
      btn.classList.add("cart-dance");
      window.setTimeout(() => btn.classList.remove("cart-dance"), 600);
    } catch {
      /* ignore */
    }
  };

  // Ensure hotspot never exceeds player bounds even if marker >100% or <0%
  positionHotspot(
    spot: HTMLDivElement,
    xPercent: number,
    yPercent: number,
    container?: HTMLElement
  ) {
    const ref = container ?? this.wrapper;
    const wrapperWidth = ref?.clientWidth || ref?.offsetWidth || 0;
    const wrapperHeight = ref?.clientHeight || ref?.offsetHeight || 0;
    const spotWidth = 32;
    const spotHeight = 32;

    // Clamp incoming percentages to [0, 100]
    const safeX = Math.min(Math.max(Number(xPercent) || 0, 0), 100);
    const safeY = Math.min(Math.max(Number(yPercent) || 0, 0), 100);

    // If we can't measure, clamp percent and use %
    if (!wrapperWidth || !wrapperHeight) {
      spot.style.left = `${safeX}%`;
      spot.style.top = `${safeY}%`;
      return;
    }

    // Calculate the center position of the hotspot
    const centerX = (safeX / 100) * wrapperWidth;
    const centerY = (safeY / 100) * wrapperHeight;

    // Calculate the top-left position by subtracting half the spot dimensions
    const left = centerX - spotWidth / 2;
    const top = centerY - spotHeight / 2;

    // Clamp to ensure the hotspot stays within bounds
    const clampedLeft = Math.max(
      0,
      Math.min(wrapperWidth - spotWidth, Math.round(left))
    );
    const clampedTop = Math.max(
      0,
      Math.min(wrapperHeight - spotHeight, Math.round(top))
    );

    spot.style.left = `${clampedLeft}px`;
    spot.style.top = `${clampedTop}px`;
  }

  /**
   * Remove all hotspots from the player
   */
  removeAllHotspots() {
    const hotspots = this.wrapper.querySelectorAll(".hotspot");
    hotspots.forEach((hotspot) => {
      if (hotspot.parentNode) {
        hotspot.remove();
      }
    });
    this.isHotspotVisible = false;
  }

  /**
   * Returns the internal playlist slot container for custom UI injection
   */
  public getPlaylistSlot(): HTMLDivElement | null {
    return this.playlistSlot ?? null;
  }

  /**
   * Returns the video overlay div (covers the video, pointer-events: none by default).
   * Use this to inject custom UI (e.g. play/pause) on top of the video. Set
   * pointer-events: auto on injected elements so they receive clicks.
   */
  public getVideoOverlay(): HTMLDivElement | null {
    return this.videoOverLay ?? null;
  }

  /**
   * Returns the overlay that hosts declarative **named slots** (`slot="top-right"`, etc.).
   * Prefer adding children to `fastpix-player` in HTML with `slot="…"`; use this for
   * programmatic access (e.g. advanced styling via shadow `part="user-slots"`).
   */
  public getUserSlotsOverlay(): HTMLElement | null {
    return this.userSlotsOverlay ?? null;
  }

  public setNextHandler(handler: (ctx: any) => void) {
    if (typeof handler === "function") {
      this.customNext = handler;
    } else {
      console.warn("setNextHandler expects a function");
    }
  }

  public setPrevHandler(handler: (ctx: any) => void) {
    if (typeof handler === "function") {
      this.customPrev = handler;
    } else {
      console.warn("setPrevHandler expects a function");
    }
  }

  /**
   * Returns a snapshot of available audio tracks from HLS.
   * Useful for custom UIs (e.g. Shorts React app).
   * Returns: { id: string; label: string; language?: string; isDefault: boolean; isCurrent: boolean; }[]
   */
  public getAudioTracks() {
    const { audioTracks, currentAudioTrackId } = getFormattedAudioTracks(this);
    this.audioTracks = audioTracks;
    this.currentAudioTrackId = currentAudioTrackId;
    return this.audioTracks;
  }

  /**
   * Returns a snapshot of available subtitle/caption tracks from the video element.
   * Returns: { id: string; label: string; language?: string; isDefault: boolean; isCurrent: boolean; }[]
   */
  public getSubtitleTracks() {
    const { subtitleTracks, currentSubtitleTrackId } =
      getFormattedSubtitleTracks(this);
    this.subtitleTracks = subtitleTracks;
    this.currentSubtitleTrackId = currentSubtitleTrackId;
    return this.subtitleTracks;
  }

  /**
   * Programmatically switch the active audio track.
   * Accepts a label/language string (no numeric ids).
   *
   * Matching rules (case-insensitive):
   * - First match by `TrackInfo.label`
   */
  public setAudioTrack(languageName: string) {
    const hlsAny: any = this.hls as any;
    if (!hlsAny || !Array.isArray(hlsAny.audioTracks)) return;

    if (typeof languageName !== "string") {
      console.warn(
        "setAudioTrack expects a label/language string (numeric track ids are not supported)."
      );
      return;
    }

    const key = languageName.trim().toLowerCase();
    if (!key) {
      console.warn("setAudioTrack: empty label/language string");
      return;
    }

    const liveTracks: any[] = Array.isArray(hlsAny.audioTracks)
      ? hlsAny.audioTracks
      : [];
    const manifestTracks: any[] = Array.isArray(this.audioTracksRetrieved)
      ? this.audioTracksRetrieved
      : [];

    const resolveIndex = (tracks: any[]): number => {
      if (!Array.isArray(tracks) || tracks.length === 0) return -1;
      let idx = tracks.findIndex(
        (t: any) => (t?.name ?? "").toString().trim().toLowerCase() === key
      );
      if (idx >= 0) return idx;
      idx = tracks.findIndex(
        (t: any) => (t?.lang ?? "").toString().trim().toLowerCase() === key
      );
      return idx;
    };

    let resolvedIndex = resolveIndex(liveTracks);
    if (resolvedIndex < 0) {
      const mi = resolveIndex(manifestTracks);
      if (mi >= 0 && mi < liveTracks.length) {
        resolvedIndex = mi;
      }
    }

    if (
      resolvedIndex < 0 ||
      resolvedIndex >= liveTracks.length ||
      liveTracks.length === 0
    ) {
      console.warn(`Audio track "${languageName}" not found`);
      return;
    }

    try {
      if (this.debugAttribute) {
        console.debug("[fastpix-audio] setAudioTrack", {
          label: languageName,
          resolvedIndex,
          muted: this.video?.muted,
          paused: this.video?.paused,
        });
      }
      const previousAudioTrackId =
        typeof hlsAny.audioTrack === "number" ? hlsAny.audioTrack : -1;
      nudgePlaybackAfterAudioTrackSwitch(
        this,
        this.hls,
        resolvedIndex,
        previousAudioTrackId
      );
      applyAudioTrackSwitch(this, resolvedIndex);
      if (
        !shouldUseLightweightAudioTrackSwitchPath(
          this.hls,
          previousAudioTrackId,
          resolvedIndex
        )
      ) {
        directResumePlaybackAfterAudioTrackChange(this, true);
      }
      // One deferred menu refresh (avoid double rebuild + long setTimeout handlers).
      queueMicrotask(() => {
        runAfterNextPaint(() => {
          try {
            if (hlsAny?.audioTrack !== resolvedIndex) {
              applyAudioTrackSwitch(this, resolvedIndex);
            }
            rebuildAudioMenuUI(this);
          } catch {
            /* ignore */
          }
        });
      });
      // Refresh cached info and emit change event
      const tracks = this.getAudioTracks();
      const currentId = this.currentAudioTrackId;

      this.dispatchEvent(
        new CustomEvent("fastpixaudiochange", {
          detail: {
            tracks,
            currentId,
            currentTrack: Array.isArray(tracks)
              ? (tracks.find((t: any) => t?.isCurrent) ?? null)
              : null,
          },
        })
      );
    } catch (error) {
      console.error("Error switching audio track via setAudioTrack:", error);
    }
  }

  /**
   * Programmatically switch the active subtitle track.
   * Accepts a label/language string, or null to turn subtitles off (no numeric ids).
   *
   * Matching rules (case-insensitive):
   * - First match by `TrackInfo.label`
   */
  public setSubtitleTrack(languageName: string | null) {
    if (!this.video?.textTracks) return;

    const tracks: TextTrack[] = Array.from(this.video.textTracks || []);
    // Map to only subtitle/caption kind
    const subtitleEntries = tracks
      .map((track, index) => ({ track, index }))
      .filter(
        ({ track }) => track.kind === "subtitles" || track.kind === "captions"
      );

    if (languageName === null) {
      // Turn off all subtitles
      subtitleEntries.forEach(({ track }) => {
        track.mode = "disabled";
      });
    } else {
      if (typeof languageName !== "string") {
        console.warn(
          "setSubtitleTrack expects a label/language string or null (numeric track ids are not supported)."
        );
        return;
      }

      const key = languageName.trim().toLowerCase();
      if (!key) {
        console.warn("setSubtitleTrack: empty label/language string");
        return;
      }

      // Resolve against underlying textTracks entries (handles de-duped snapshots).
      const resolvedEntry = subtitleEntries.find(
        ({ track }) =>
          (track?.label ?? "").toString().trim().toLowerCase() === key
      );
      const resolvedIndex =
        resolvedEntry && typeof resolvedEntry.index === "number"
          ? resolvedEntry.index
          : -1;

      if (resolvedIndex < 0) {
        console.warn(`Subtitle track "${languageName}" not found`);
        return;
      }

      // Enable the track matching the resolved index
      subtitleEntries.forEach(({ track, index }) => {
        track.mode = index === resolvedIndex ? "showing" : "disabled";
      });
    }

    // Refresh cached info and emit change event
    const tracksInfo = this.getSubtitleTracks();
    const currentId = this.currentSubtitleTrackId;

    this.dispatchEvent(
      new CustomEvent("fastpixsubtitlechange", {
        detail: {
          tracks: tracksInfo,
          currentId,
          currentTrack: Array.isArray(tracksInfo)
            ? (tracksInfo.find((t: any) => t?.isCurrent) ?? null)
            : null,
        },
      })
    );
  }

  /**
   * Public helper to fully disable subtitles from external UIs.
   * This is equivalent to clicking the "Off" button in the built‑in subtitle menu:
   * it calls disableAllSubtitles (clearing tracks, container, and storage)
   * and then emits fastpixsubtitlechange so listeners can update their state.
   */
  public disableSubtitles() {
    // Mirror internal Off-button behavior
    disableAllSubtitles(this as any);

    // Refresh cached info and emit change event so external UIs stay in sync
    const tracksInfo = this.getSubtitleTracks();
    const currentId = this.currentSubtitleTrackId;

    this.dispatchEvent(
      new CustomEvent("fastpixsubtitlechange", {
        detail: { tracks: tracksInfo, currentId },
      })
    );

    // If the internal subtitle menu is open, close it to match Off-button UX
    if (this.subtitleMenu && this.subtitleMenu.style?.display !== "none") {
      this.subtitleMenu.style.display = "none";
    }
  }

  /**
   * Returns HLS video quality levels from the manifest (UI order, `rendition-order` respected).
   * Empty array for audio-only or non-multivariant streams.
   */
  public getQualityLevels() {
    return getFormattedQualityLevels(this);
  }

  /**
   * Locks playback to one rendition by hls.js level index (`id` from `getQualityLevels()`).
   * Does not change `streamUrl`; uses the same path as the built-in resolution menu.
   */
  public setQualityLevel(levelId: number) {
    setQualityLevelForContext(this, levelId);
  }

  /**
   * Enables adaptive bitrate (Auto) and clears a manual lock — same as the built-in Auto control.
   */
  public setQualityAuto() {
    applyQualityAuto(this);
  }

  /**
   * Current mode (auto vs manual), locked level, and actually loaded level for custom quality UIs.
   */
  public getPlaybackQuality() {
    return getPlaybackQualityState(this);
  }
}

if (!windowObject.customElements.get("fastpix-player")) {
  windowObject.customElements.define("fastpix-player", FastPixPlayer);
}

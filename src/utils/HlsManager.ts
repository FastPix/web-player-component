import type { HlsConfig } from "hls.js";
import type HlsInstanceType from "hls.js";

import { getHlsConstructor, loadHlsFromCdn } from "./loadHlsFromCdn.js";
import { hideError, showError, LIVE_INACTIVE_MESSAGE } from "./ErrorElement.js";
import {
  hideLoader,
  hideLoaderWhenIdle,
  hideMenus,
  showLoader,
} from "./DomVisibilityManager.js";
import { toggleAudioMenu, toggleResolutionMenu } from "./ToggleController.js";
import { createMenuHeader } from "./MenuTheme";
import { ResolutionIcon } from "../icons/ResolutionIcon/index";
import { AudioIcon } from "../icons/AudioIcon/index";
import { documentObject } from "./CustomElements.js";
import { installCodecFilter } from "./codecSelection.js";
import { isChromecastConnected } from "./CastHandler.js";
import {
  applyQualityAuto,
  dispatchFastpixQualityChange,
  dispatchFastpixQualityFailed,
  dispatchFastpixQualityLevelsReady,
  performManualQualitySwitch,
} from "./qualityResolution.js";

function HlsApi(): any {
  return getHlsConstructor();
}

/** Defer past the next paint so timer callbacks only schedule work (fewer DevTools violations). */
export function runAfterNextPaint(fn: () => void): void {
  requestAnimationFrame(() => {
    requestAnimationFrame(fn);
  });
}

/** Prefetch next fragment for VOD only — helps alt-audio after track change; off for live to avoid extra edge requests. */
export function startFragPrefetchForStreamType(
  streamType: string | null | undefined
): boolean {
  return streamType === "on-demand";
}

/**
 * hls.js settings that depend on the stream type. Applied on every hls.js
 * instance we create, after `configHls`.
 * - lowLatencyMode is for live (LL-HLS part loading, live-edge targeting);
 *   on VOD it only adds overhead, so it's off for on-demand.
 * - backBufferLength: live has no seek bar, so already-played video is only
 *   needed for a short rewind. Keeping 90s of it (the VOD value) on a long
 *   live session holds tens of MB of SourceBuffer memory in Chrome for nothing
 *   and brings the buffer closer to its quota. VOD keeps 90s for seeking back.
 */
export function streamTypeHlsOverrides(
  streamType: string | null | undefined
): Pick<
  HlsConfig,
  "startFragPrefetch" | "lowLatencyMode" | "backBufferLength"
> {
  const isVod = streamType === "on-demand";
  return {
    startFragPrefetch: startFragPrefetchForStreamType(streamType),
    lowLatencyMode: !isVod,
    backBufferLength: isVod ? 90 : 30,
  };
}

// Strongest first. Hardware-secure levels (Widevine L1) keep decoded frames out
// of reach of screen-capture tools such as Loom, which record black instead.
// SW_SECURE_CRYPTO stays as the last resort so devices that only have L3
// (e.g. desktop Chrome on macOS/Linux) keep playing exactly as before.
const WIDEVINE_VIDEO_ROBUSTNESS_LEVELS = [
  "HW_SECURE_ALL",
  "HW_SECURE_DECODE",
  "HW_SECURE_CRYPTO",
  "SW_SECURE_DECODE",
  "SW_SECURE_CRYPTO",
];

const WIDEVINE_ROBUSTNESS_VALUES = new Set(WIDEVINE_VIDEO_ROBUSTNESS_LEVELS);

/**
 * hls.js applies `drmSystemOptions` robustness to every key system. Widevine
 * values ("SW_SECURE_CRYPTO"…) are invalid for PlayReady, whose CDM would then
 * refuse access, so clear them and let PlayReady use its default level.
 */
function withoutWidevineRobustness(
  configs: MediaKeySystemConfiguration[]
): MediaKeySystemConfiguration[] {
  const clear = (caps?: MediaKeySystemMediaCapability[]) =>
    caps?.map((cap) =>
      cap.robustness && WIDEVINE_ROBUSTNESS_VALUES.has(cap.robustness)
        ? { ...cap, robustness: "" }
        : cap
    );
  return configs.map((config) => ({
    ...config,
    videoCapabilities: clear(config.videoCapabilities),
    audioCapabilities: clear(config.audioCapabilities),
  }));
}

const PLAYREADY = "com.microsoft.playready";
// Edge exposes PlayReady security levels through this key system:
// "3000" = SL3000, hardware (decoded frames are protected, so screen
// recorders capture black), "2000" = SL2000, software.
const PLAYREADY_RECOMMENDATION = "com.microsoft.playready.recommendation";
const PLAYREADY_HARDWARE_ROBUSTNESS = "3000";

/** Per hls.js instance: which key formats the stream's playlists carry. */
interface DrmStreamState {
  keyFormats: Set<string>;
  // From the key METHOD: SAMPLE-AES is cbcs, SAMPLE-AES-CTR is cenc.
  encryptionScheme?: "cbcs" | "cenc";
  hls?: any;
  // The player element: read for the `prefer-playready` attribute.
  context?: any;
  // Verbose "[FastPix DRM]" logs: page URL contains `fp-drm-debug`, or the
  // player has the `drm-debug` attribute.
  debug?: boolean;
  urlsLogged?: boolean;
  // The device answered yes to PlayReady level 3000 (hardware DRM).
  playReadyHardware?: boolean;
  // What was picked, e.g. "PlayReady 3000", for the "playing" log.
  chosen?: string;
}

// Indirect console ref so the build's `drop: ["console"]` keeps these logs.
// Only reached in DRM debug mode (`drm-debug` attribute or `fp-drm-debug` in
// the page URL): a normal page gets no console output from the player.
function drmLog(...args: unknown[]): void {
  globalThis.console?.log("[FastPix DRM]", ...args);
}
function drmDebug(state: DrmStreamState | undefined, ...args: unknown[]) {
  if (state?.debug) drmLog(...args);
}
function errorText(error: unknown): string {
  const e = error as any;
  return e ? `${e.name ?? "Error"}: ${e.message ?? e}` : "unknown error";
}

const KEY_FORMAT_NAMES: Record<string, string> = {
  "urn:uuid:edef8ba9-79d6-4ace-a3c8-27dcd51d21ed": "Widevine",
  "com.microsoft.playready": "PlayReady",
  "com.apple.streamingkeydelivery": "FairPlay",
  "org.w3.clearkey": "ClearKey",
};

/** requestMediaKeySystemAccess that reports each attempt in debug mode. */
async function tryKeySystemAccess(
  state: DrmStreamState | undefined,
  keySystem: string,
  configs: MediaKeySystemConfiguration[]
): Promise<MediaKeySystemAccess> {
  const cap = configs[0]?.videoCapabilities?.[0] as any;
  const label = `${keySystem} robustness="${cap?.robustness ?? ""}"${
    cap?.encryptionScheme ? ` scheme=${cap.encryptionScheme}` : ""
  }`;
  try {
    const access = await navigator.requestMediaKeySystemAccess(
      keySystem,
      configs
    );
    drmDebug(state, `✅ supported: ${label}`);
    if (state?.debug) {
      try {
        const granted = access.getConfiguration();
        const caps = (list?: readonly MediaKeySystemMediaCapability[]) =>
          (list ?? [])
            .map(
              (c: any) =>
                `${c.contentType} robustness="${c.robustness ?? ""}"${
                  c.encryptionScheme ? ` scheme=${c.encryptionScheme}` : ""
                }`
            )
            .join(" | ") || "none";
        drmLog(
          `   granted video: ${caps(granted.videoCapabilities)}\n   granted audio: ${caps(
            granted.audioCapabilities
          )}\n   sessionTypes=${granted.sessionTypes} persistentState=${granted.persistentState} distinctiveIdentifier=${granted.distinctiveIdentifier}`
        );
      } catch {
        // getConfiguration unsupported
      }
    }
    return access;
  } catch (error) {
    drmDebug(state, `❌ not supported: ${label} (${errorText(error)})`);
    throw error;
  }
}

function withPlayReadyRobustness(
  configs: MediaKeySystemConfiguration[],
  videoRobustness: string,
  encryptionScheme?: string
): MediaKeySystemConfiguration[] {
  // Naming the scheme makes the browser check it too: some hardware PlayReady
  // devices support cenc but not cbcs, and must then fall back.
  const scheme = encryptionScheme ? { encryptionScheme } : {};
  return withoutWidevineRobustness(configs).map((config) => ({
    ...config,
    videoCapabilities: (config.videoCapabilities ?? []).map((cap) => ({
      ...cap,
      ...scheme,
      robustness: videoRobustness,
    })),
    audioCapabilities: config.audioCapabilities?.map((cap) => ({
      ...cap,
      ...scheme,
    })),
  }));
}

/**
 * Ask for PlayReady at one security level. With the stream's encryption scheme
 * first (most precise); then without it, because Edge can refuse the
 * `encryptionScheme` hint for a level it plays fine: Edge on Windows refused
 * "3000 + cbcs" yet played a cbcs stream at 3000 (screen recording black).
 */
async function requestPlayReadyLevel(
  state: DrmStreamState | undefined,
  configs: MediaKeySystemConfiguration[],
  robustness: string
): Promise<MediaKeySystemAccess> {
  const scheme = state?.encryptionScheme;
  if (scheme) {
    try {
      return await tryKeySystemAccess(
        state,
        PLAYREADY_RECOMMENDATION,
        withPlayReadyRobustness(configs, robustness, scheme)
      );
    } catch {
      // retry without the scheme hint below
    }
  }
  return tryKeySystemAccess(
    state,
    PLAYREADY_RECOMMENDATION,
    withPlayReadyRobustness(configs, robustness)
  );
}

/**
 * PlayReady access. The classic "com.microsoft.playready" key system is asked
 * first, with no robustness and no scheme: Edge then picks the level itself
 * (hardware where the device has it). On Edge/Windows this is the request that
 * played our cbcs streams with clean audio; asking the ".recommendation" key
 * system for robustness "3000" protected the video but made the audio crack.
 * The ".recommendation" levels stay as a fallback for browsers without the
 * classic key system.
 */
async function requestPlayReadyAccess(
  configs: MediaKeySystemConfiguration[],
  state?: DrmStreamState,
  // false: only probe support, without recording or logging a choice.
  choose = true
): Promise<MediaKeySystemAccess> {
  try {
    const access = await tryKeySystemAccess(
      state,
      PLAYREADY,
      withoutWidevineRobustness(configs)
    );
    if (!choose) return access;
    if (state) {
      state.chosen = state.playReadyHardware
        ? "PlayReady (hardware DRM detected)"
        : "PlayReady";
    }
    drmDebug(
      state,
      state?.playReadyHardware
        ? "Using PlayReady (hardware DRM detected: screen recording should be blocked)"
        : "Using PlayReady"
    );
    return access;
  } catch {
    // classic key system not available: try the explicit levels below
  }
  for (const robustness of [PLAYREADY_HARDWARE_ROBUSTNESS, "2000"]) {
    try {
      const access = await requestPlayReadyLevel(state, configs, robustness);
      if (!choose) return access;
      if (state) state.chosen = `PlayReady ${robustness}`;
      drmDebug(
        state,
        `Using PlayReady, security level ${robustness} (${
          robustness === PLAYREADY_HARDWARE_ROBUSTNESS
            ? "hardware: screen recording is blocked"
            : "software: screen recording is possible"
        })`
      );
      return access;
    } catch {
      // not available at this level
    }
  }
  throw new Error("PlayReady is not available");
}

/** True when the player has the `prefer-playready` attribute. */
function prefersPlayReady(state?: DrmStreamState): boolean {
  try {
    return !!state?.context?.hasAttribute?.("prefer-playready");
  } catch {
    return false;
  }
}

/**
 * With `prefer-playready`: true when this stream can use PlayReady hardware
 * DRM instead of Widevine. The playlist carries a PlayReady key, a PlayReady
 * licence URL is set, and the device has PlayReady SL3000 (Edge on Windows
 * with supported graphics). Software-only PlayReady protects no better than
 * Widevine, so those devices stay on Widevine. Without the attribute, Widevine
 * stays primary and PlayReady is only used when Widevine is not available.
 */
async function preferPlayReady(
  configs: MediaKeySystemConfiguration[],
  state?: DrmStreamState
): Promise<boolean> {
  if (!state || !prefersPlayReady(state)) return false;
  // hls.js may ask for access while the MANIFEST_LOADED event that carries the
  // session keys is still being dispatched: let our listener record them first.
  await Promise.resolve();
  drmDebug(
    state,
    "Stream keys:",
    [...state.keyFormats].map((f) => KEY_FORMAT_NAMES[f] ?? f).join(", ") ||
      "none found",
    "| encryption:",
    state.encryptionScheme ?? "unknown"
  );
  if (!state.keyFormats.has(PLAYREADY)) {
    drmDebug(state, "PlayReady skipped: the stream has no PlayReady key");
    return false;
  }
  if (!state.hls?.config?.drmSystems?.[PLAYREADY]?.licenseUrl) {
    drmDebug(state, "PlayReady skipped: no PlayReady licence URL (drm-token?)");
    return false;
  }
  try {
    // Hardware check: the level-3000 answer tells us the device has PlayReady
    // hardware DRM. Playback itself uses requestPlayReadyAccess.
    await requestPlayReadyLevel(state, configs, PLAYREADY_HARDWARE_ROBUSTNESS);
    await requestPlayReadyAccess(configs, state, false);
    state.playReadyHardware = true;
    return true;
  } catch {
    drmDebug(
      state,
      "prefer-playready: PlayReady hardware DRM not available on this device/browser for this stream, using Widevine"
    );
    return false;
  }
}

/**
 * hls.js `requestMediaKeySystemAccessFunc`. hls.js tries Widevine before
 * PlayReady, so by default Widevine is primary and PlayReady the fallback.
 * - Widevine: strongest video robustness the device supports. With the
 *   `prefer-playready` attribute, when the stream also has PlayReady and the
 *   device has PlayReady hardware DRM (Edge on Windows), Widevine is declined
 *   so hls.js moves on to PlayReady: desktop Widevine there is software-only
 *   and can be screen-recorded.
 * - PlayReady: classic key system first, see requestPlayReadyAccess.
 * - Other key systems (FairPlay) are passed through untouched.
 */
async function requestMediaKeySystemAccessWithBestRobustness(
  keySystem: string,
  configs: MediaKeySystemConfiguration[],
  state?: DrmStreamState
): Promise<MediaKeySystemAccess> {
  if (!navigator.requestMediaKeySystemAccess) {
    throw new Error(
      `navigator.requestMediaKeySystemAccess is not available (protocol ${location.protocol})`
    );
  }
  if (state?.debug && !state.chosen && !state.urlsLogged) {
    state.urlsLogged = true;
    drmLog(
      "Licence URLs configured for:",
      Object.entries(state.hls?.config?.drmSystems ?? {})
        .filter(([, v]: [string, any]) => v?.licenseUrl)
        .map(([k]) => k)
        .join(", ") || "none"
    );
  }
  drmDebug(state, `hls.js asks for key system: ${keySystem}`);
  if (keySystem === PLAYREADY) {
    await Promise.resolve();
    return requestPlayReadyAccess(configs, state);
  }
  if (keySystem !== "com.widevine.alpha") {
    const access = await tryKeySystemAccess(state, keySystem, configs);
    if (state) state.chosen = keySystem;
    drmDebug(state, `Using ${keySystem}`);
    return access;
  }

  if (await preferPlayReady(configs, state)) {
    drmDebug(
      state,
      "prefer-playready: PlayReady hardware DRM available, using it instead of Widevine"
    );
    throw new Error("Widevine skipped: prefer-playready is set");
  }

  let lastError: unknown;
  for (const robustness of WIDEVINE_VIDEO_ROBUSTNESS_LEVELS) {
    const candidates = configs.map((config) => ({
      ...config,
      videoCapabilities: (config.videoCapabilities ?? []).map((capability) => ({
        ...capability,
        robustness,
      })),
    }));
    try {
      const access = await tryKeySystemAccess(state, keySystem, candidates);
      if (state) state.chosen = `Widevine ${robustness}`;
      drmDebug(
        state,
        `Using Widevine, robustness ${robustness} (${
          robustness.startsWith("HW_")
            ? "hardware: screen recording is blocked"
            : "software: screen recording is possible"
        })`
      );
      return access;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("No supported Widevine robustness level");
}

function isDrmDebugEnabled(context: any): boolean {
  try {
    return (
      !!context?.hasAttribute?.("drm-debug") ||
      /fp-drm-debug/.test(globalThis.location?.href ?? "")
    );
  } catch {
    return false;
  }
}

/**
 * Debug mode: what this browser/device supports, independent of the stream,
 * so one log shows which DRM level and encryption scheme could be used.
 */
async function logDrmCapabilityReport(): Promise<void> {
  if (!navigator.requestMediaKeySystemAccess) {
    drmLog("Capability report: EME not available (page not https?)");
    return;
  }
  const video = 'video/mp4; codecs="avc1.640028"';
  const checks: Array<[string, string, string]> = [];
  for (const scheme of ["cenc", "cbcs", ""]) {
    for (const r of ["3000", "2000"]) {
      checks.push([PLAYREADY_RECOMMENDATION, r, scheme]);
    }
    for (const r of ["HW_SECURE_ALL", "SW_SECURE_DECODE"]) {
      checks.push(["com.widevine.alpha", r, scheme]);
    }
  }
  checks.push([PLAYREADY, "", ""]);
  const lines = await Promise.all(
    checks.map(async ([keySystem, robustness, encryptionScheme]) => {
      try {
        await navigator.requestMediaKeySystemAccess(keySystem, [
          {
            initDataTypes: ["cenc"],
            videoCapabilities: [
              encryptionScheme
                ? ({ contentType: video, robustness, encryptionScheme } as any)
                : robustness
                  ? { contentType: video, robustness }
                  : { contentType: video },
            ],
          },
        ]);
        return `  ✅ ${keySystem} ${robustness || "(no robustness)"} ${encryptionScheme || "(no scheme)"}`;
      } catch {
        return `  ❌ ${keySystem} ${robustness || "(no robustness)"} ${encryptionScheme || "(no scheme)"}`;
      }
    })
  );
  drmLog(
    "Capability report (3000 / HW_SECURE_ALL = hardware, blocks recording):\n" +
      lines.join("\n")
  );
}

/** Debug mode: log stalls, nudges, buffer gaps and playback events. */
function installPlaybackDebugLogging(
  context: any,
  hls: any,
  Events: any
): void {
  const video: HTMLVideoElement | undefined = context?.video;
  if (!video) return;
  const t = () => video.currentTime.toFixed(2);
  const ranges = (r: TimeRanges | undefined) => {
    const out: string[] = [];
    for (let i = 0; r && i < r.length; i++) {
      out.push(`${r.start(i).toFixed(2)}-${r.end(i).toFixed(2)}`);
    }
    return out.join(" ") || "none";
  };
  const sourceBufferRanges = () => {
    const ms: any =
      (video as any).srcObject ?? hls.bufferController?.mediaSource;
    const sbs: any = ms?.sourceBuffers;
    const parts: string[] = [];
    for (let i = 0; sbs && i < sbs.length; i++) {
      const mime = (sbs[i] as any)?.__fpType ?? `sb${i}`;
      try {
        parts.push(`${mime}[${ranges(sbs[i].buffered)}]`);
      } catch {
        // detached
      }
    }
    return parts.join(" ");
  };

  hls.on(Events.ERROR, (_e: any, data: any) => {
    if (data?.type === "keySystemError") return;
    drmLog(
      `hls.js ${data?.fatal ? "FATAL " : ""}${data?.type}/${data?.details} at t=${t()}`,
      data?.details === "bufferNudgeOnStall"
        ? "(playhead nudged forward: audible cut)"
        : data?.details === "bufferSeekOverHole"
          ? "(jumped over a buffer gap: audible cut)"
          : ""
    );
  });
  hls.on(Events.BUFFER_CODECS, (_e: any, data: any) => {
    drmLog(
      "Tracks:",
      Object.entries(data ?? {})
        .map(([k, v]: [string, any]) => `${k}=${v?.codec ?? "?"}`)
        .join(", ")
    );
  });
  hls.on(Events.AUDIO_TRACK_SWITCHED, (_e: any, data: any) => {
    drmLog(`Audio track switched to ${data?.id} at t=${t()}`);
  });

  let lastWaiting = 0;
  video.addEventListener("waiting", () => {
    lastWaiting = performance.now();
    drmLog(
      `Video waiting (buffer empty) at t=${t()} buffered=${ranges(video.buffered)} ${sourceBufferRanges()}`
    );
  });
  video.addEventListener("playing", () => {
    if (lastWaiting) {
      drmLog(
        `Resumed after ${Math.round(performance.now() - lastWaiting)} ms at t=${t()}`
      );
      lastWaiting = 0;
    }
  });
  video.addEventListener("seeking", () => drmLog(`Seeking to t=${t()}`));
  video.addEventListener("ratechange", () =>
    drmLog(`Playback rate ${video.playbackRate} at t=${t()}`)
  );
  video.addEventListener("stalled", () =>
    drmLog(`Network stalled at t=${t()}`)
  );

  // Every 5 s while playing: time drift, buffer ahead and dropped frames.
  let lastWall = performance.now();
  let lastMedia = video.currentTime;
  const timer = setInterval(() => {
    if (!video.isConnected) {
      clearInterval(timer);
      return;
    }
    if (video.paused) {
      lastWall = performance.now();
      lastMedia = video.currentTime;
      return;
    }
    const wall = (performance.now() - lastWall) / 1000;
    const media = video.currentTime - lastMedia;
    const q = (video as any).getVideoPlaybackQuality?.();
    drmLog(
      `Health t=${t()} played ${media.toFixed(2)}s in ${wall.toFixed(2)}s` +
        ` buffered=${ranges(video.buffered)}` +
        (q ? ` dropped=${q.droppedVideoFrames}/${q.totalVideoFrames}` : "")
    );
    lastWall = performance.now();
    lastMedia = video.currentTime;
  }, 5000);
}

/** Debug mode: log licence requests, key statuses and DRM errors. */
function installDrmDebugLogging(
  context: any,
  hls: any,
  Events: any,
  state: DrmStreamState
): void {
  drmLog("Debug logging on. Browser:", navigator.userAgent);
  void logDrmCapabilityReport();

  const previousXhrSetup = hls.config.licenseXhrSetup;
  hls.config.licenseXhrSetup = function (
    this: any,
    xhr: XMLHttpRequest,
    url: string,
    keyContext: any,
    challenge: Uint8Array
  ) {
    const system = keyContext?.keySystem ?? "?";
    const started = performance.now();
    drmLog(`Licence request (${system}) → ${url.split("?")[0]}`);
    xhr.addEventListener("loadend", () => {
      drmLog(
        `Licence response (${system}): HTTP ${xhr.status} in ${Math.round(
          performance.now() - started
        )} ms${xhr.status === 200 ? " ✅" : " ❌"}`
      );
    });
    const session: MediaKeySession | undefined = keyContext?.mediaKeysSession;
    if (session && !(session as any).__fpDrmLogged) {
      (session as any).__fpDrmLogged = true;
      session.addEventListener("keystatuseschange", () => {
        const statuses: string[] = [];
        session.keyStatuses.forEach((status: any, keyId: any) => {
          // Edge/Xbox pass (keyId, status) in the opposite order.
          statuses.push(typeof status === "string" ? status : String(keyId));
        });
        drmLog(
          `Key status: ${statuses.join(", ")}${
            statuses.includes("output-restricted")
              ? " (the display/HDCP does not meet the licence's output rules)"
              : ""
          }`
        );
      });
    }
    return previousXhrSetup?.call(this, xhr, url, keyContext, challenge);
  };

  // Playback health: audio cuts with hardware DRM usually show up here as
  // stalls, hls.js nudges (small playhead jumps) or gaps in the buffer.
  installPlaybackDebugLogging(context, hls, Events);

  hls.on(Events.ERROR, (_e: any, data: any) => {
    if (data?.type !== "keySystemError") return;
    drmLog(
      `DRM error: ${data.details}${data.fatal ? " (fatal)" : ""}`,
      data.response?.code ? `HTTP ${data.response.code}` : "",
      data.error ? errorText(data.error) : (data.reason ?? "")
    );
  });

  const video: HTMLVideoElement | undefined = context?.video;
  video?.addEventListener("error", () => {
    const err = video.error;
    drmLog(`Video error: code ${err?.code} ${err?.message ?? ""}`);
  });
  video?.addEventListener(
    "playing",
    () => {
      drmLog(
        "Video is playing. DRM:",
        state.chosen ??
          ((video as any).mediaKeys
            ? "native (Safari)"
            : "none (not encrypted)")
      );
    },
    { once: true }
  );
}

/**
 * Give this hls.js instance its own key-system access function, which knows
 * the stream's key formats (from session keys and level playlists), so with
 * `prefer-playready` Widevine is only declined when the stream really offers
 * PlayReady.
 */
function installDrmKeySystemPreference(context: any): void {
  const hls = context.hls;
  const Events = HlsApi().Events;
  if (!hls?.config || !Events) return;
  const state: DrmStreamState = {
    keyFormats: new Set(),
    hls,
    context,
    debug: isDrmDebugEnabled(context),
  };
  const addKeyFormat = (key: any) => {
    if (key?.keyFormat) state.keyFormats.add(key.keyFormat);
    if (key?.method === "SAMPLE-AES") state.encryptionScheme = "cbcs";
    else if (/^SAMPLE-AES-(CTR|CENC)$/.test(key?.method ?? ""))
      state.encryptionScheme = "cenc";
  };
  hls.on(Events.MANIFEST_LOADED, (_e: any, data: any) => {
    data?.sessionKeys?.forEach(addKeyFormat);
  });
  const fromDetails = (_e: any, data: any) => {
    data?.details?.encryptedFragments?.forEach((frag: any) => {
      Object.values(frag?.levelkeys ?? {}).forEach(addKeyFormat);
    });
  };
  hls.on(Events.LEVEL_LOADED, fromDetails);
  hls.on(Events.AUDIO_TRACK_LOADED, fromDetails);
  hls.config.requestMediaKeySystemAccessFunc = (
    keySystem: string,
    configs: MediaKeySystemConfiguration[]
  ) => requestMediaKeySystemAccessWithBestRobustness(keySystem, configs, state);
  if (state.debug) installDrmDebugLogging(context, hls, Events, state);
}

const configHls: Partial<HlsConfig> = {
  maxMaxBufferLength: 120,
  autoStartLoad: true,
  debug: false,
  enableWorker: false,
  startLevel: -1, // ABR picks initial level → fast start, then upgrades as network allows
  backBufferLength: 90,
  emeEnabled: true,
  lowLatencyMode: false, // set per stream type by streamTypeHlsOverrides()
  capLevelToPlayerSize: true,

  // ABR: fast start + upgrade when network improves
  abrMaxWithRealBitrate: true,
  abrEwmaFastLive: 2,
  abrEwmaSlowLive: 8,
  abrEwmaFastVoD: 3, // VOD: react quickly to bandwidth changes
  abrEwmaSlowVoD: 9, // VOD: smooth estimate, still allows upgrade when network improves
  abrBandWidthUpFactor: 0.85, // Use 85% of estimated bandwidth for upgrade → switch up sooner when headroom exists
  abrBandWidthFactor: 0.8, // Slightly conservative on initial pick for stability

  drmSystems: {
    "com.widevine.alpha": {
      licenseUrl: "",
    },
    "com.apple.fps": {
      licenseUrl: "",
    },
    // Fallback when Widevine is not available (Xbox, some smart TVs), or the
    // primary system with the `prefer-playready` attribute (see
    // requestMediaKeySystemAccessWithBestRobustness).
    "com.microsoft.playready": {
      licenseUrl: "",
    },
  },
  drmSystemOptions: {
    videoRobustness: "SW_SECURE_CRYPTO",
    audioRobustness: "SW_SECURE_CRYPTO",
  },
  requestMediaKeySystemAccessFunc:
    requestMediaKeySystemAccessWithBestRobustness as HlsConfig["requestMediaKeySystemAccessFunc"],
};

const hlsInstance: HlsInstanceType | null = null;

async function setupSafariFairPlayDRM(context: any) {
  const fairplayConfig = context.config.drmSystems["com.apple.fps"];

  if (!fairplayConfig?.licenseUrl) {
    console.warn("No FairPlay license URL configured for Safari");
    return;
  }

  console.log(
    "Setting up Safari FairPlay DRM with license URL:",
    fairplayConfig.licenseUrl
  );
  console.log("FairPlay config:", fairplayConfig);

  // Check if we're actually in Safari and if FairPlay is supported
  const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  console.log("Browser detection - Safari:", isSafari);
  console.log("Video element:", context.video);
  console.log("Video src:", context.video.src);
  console.log(
    "Video canPlayType('application/vnd.apple.mpegurl'):",
    context.video.canPlayType("application/vnd.apple.mpegurl")
  );

  // Set up DRM robustness level to avoid warnings for both FairPlay and Widevine
  console.log("Setting up DRM robustness level");
  try {
    // Try FairPlay first (for Safari)
    try {
      const fairplayKeySystemAccess =
        await navigator.requestMediaKeySystemAccess("com.apple.fps.1_0", [
          {
            initDataTypes: ["cenc"],
            audioCapabilities: [
              {
                contentType: 'audio/mp4;codecs="mp4a.40.2"',
                robustness: "SW_SECURE_CRYPTO",
              },
            ],
            videoCapabilities: [
              {
                contentType: 'video/mp4;codecs="avc1.42E01E"',
                robustness: "SW_SECURE_CRYPTO",
              },
            ],
          },
        ]);

      console.log(
        "FairPlay key system access granted:",
        fairplayKeySystemAccess
      );
      const fairplayMediaKeys = await fairplayKeySystemAccess.createMediaKeys();
      await context.video.setMediaKeys(fairplayMediaKeys);
      console.log("FairPlay MediaKeys set successfully");
    } catch (fairplayError) {
      console.log("FairPlay not available, trying Widevine:", fairplayError);

      // Try Widevine (for Chrome and other browsers)
      try {
        const widevineKeySystemAccess =
          await navigator.requestMediaKeySystemAccess("com.widevine.alpha", [
            {
              initDataTypes: ["cenc"],
              audioCapabilities: [
                {
                  contentType: 'audio/mp4;codecs="mp4a.40.2"',
                  robustness: "SW_SECURE_CRYPTO",
                },
              ],
              videoCapabilities: [
                {
                  contentType: 'video/mp4;codecs="avc1.42E01E"',
                  robustness: "SW_SECURE_CRYPTO",
                },
              ],
            },
          ]);

        console.log(
          "Widevine key system access granted:",
          widevineKeySystemAccess
        );
        const widevineMediaKeys =
          await widevineKeySystemAccess.createMediaKeys();
        await context.video.setMediaKeys(widevineMediaKeys);
        console.log("Widevine MediaKeys set successfully");
      } catch (widevineError) {
        console.warn("Widevine not available:", widevineError);
      }
    }
  } catch (error) {
    console.warn("Failed to set up DRM robustness level:", error);
  }

  // Add debugging for all video events
  context.video.addEventListener("loadstart", () => {
    console.log("Video loadstart event");
  });

  context.video.addEventListener("loadedmetadata", () => {
    console.log("Video loadedmetadata event");
  });

  context.video.addEventListener("canplay", () => {
    console.log("Video canplay event");
  });

  // Handle FairPlay key message events
  console.log("Adding webkitkeymessage event listener to video element");
  context.video.addEventListener("webkitkeymessage", async (event: any) => {
    console.log("=== SAFARI FAIRPLAY EVENT FIRED ===");
    console.log("Safari FairPlay key message event:", event);
    console.log("Event messageType:", event.messageType);
    console.log(
      "Event message length:",
      event.message ? event.message.byteLength : "no message"
    );
    console.log("Event target:", event.target);
    console.log("Event currentTarget:", event.currentTarget);

    try {
      if (event.messageType === "certificate-request") {
        console.log("Handling certificate request");
        // Handle certificate request - Safari might need this to be handled properly
        const certUrl =
          fairplayConfig.certificateUrl || fairplayConfig.serverCertificateUrl;
        if (certUrl) {
          console.log("Fetching certificate from:", certUrl);
          const response = await fetch(certUrl);
          const certificate = await response.arrayBuffer();

          // Send certificate back to Safari
          const certEvent = new (window as any).WebKitMediaKeyMessageEvent(
            "webkitkeymessage",
            {
              message: certificate,
              messageType: "certificate",
            }
          );
          context.video.dispatchEvent(certEvent);
        }
      } else if (event.messageType === "license-request") {
        console.log("Handling license request - making license URL call");
        const spc = event.message;
        const licenseUrl = fairplayConfig.licenseUrl;

        console.log("Requesting FairPlay license from:", licenseUrl);

        // Send SPC to license server
        const response = await fetch(licenseUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream",
          },
          body: spc,
        });

        if (!response.ok) {
          throw new Error(
            `License request failed: ${response.status} ${response.statusText}`
          );
        }

        const ckc = await response.arrayBuffer();
        console.log("Received FairPlay license response");

        // Send CKC back to Safari
        const keyEvent = new (window as any).WebKitMediaKeyMessageEvent(
          "webkitkeymessage",
          {
            message: ckc,
            messageType: "license",
          }
        );

        context.video.dispatchEvent(keyEvent);
      } else {
        console.log("Unknown messageType:", event.messageType);
      }
    } catch (error) {
      console.error("FairPlay license request failed:", error);
    }
  });
}

/** Remove online/offline handlers from a prior `setupErrorHandling` (avoids duplicate startLoad on reconnect). */
function teardownHlsWindowNetworkListeners(context: any) {
  const t = context?.__fpHlsNetworkListenersTeardown;
  if (typeof t === "function") {
    try {
      t();
    } catch {
      /* ignore */
    }
  }
  context.__fpHlsNetworkListenersTeardown = undefined;
}

function setupErrorHandling(context: any, streamType: string | null) {
  teardownHlsWindowNetworkListeners(context);

  let networkErrorLogged = false;
  let isLoadingAllowed = true;
  let fatalFragLoadCheck = false;

  const retryHLSLoad = () => {
    const h = context?.hls;
    if (!navigator.onLine || !isLoadingAllowed || !h) return;
    try {
      if (typeof h.startLoad === "function") {
        h.startLoad();
      }
    } catch {
      /* ignore */
    }
  };

  /** Yield so startLoad is not executed inside setTimeout / online handler stacks (DevTools violations). */
  const scheduleRetryHLSLoad = () => {
    requestAnimationFrame(() => retryHLSLoad());
  };

  const handleOnline = () => {
    if (resumeLiveAfterOffline()) {
      isLoadingAllowed = true;
      networkErrorLogged = false;
    } else if (fatalFragLoadCheck) {
      showError(
        context,
        "A fatal error occurred previously while loading a fragment. Please refresh the page to try again."
      );
      fatalFragLoadCheck = false;
    } else {
      isLoadingAllowed = true;
      hideError(context);
      networkErrorLogged = false;
      scheduleRetryHLSLoad();
    }
  };

  const handleOffline = () => {
    if (context?.debugAttribute) {
      console.warn(
        "[fastpix-player] Network offline or suspended; playback may pause until connection returns."
      );
    }
    if (isChromecastConnected()) return;
    showError(context, OFFLINE_MESSAGE);
    isLoadingAllowed = false;
  };

  function fatalErrorHandling(context: any, details: any) {
    const H = HlsApi();
    if (
      details === H.ErrorDetails.LEVEL_LOAD_ERROR ||
      details === H.ErrorDetails.LEVEL_EMPTY_ERROR ||
      details === H.ErrorDetails.LEVEL_LOAD_TIMEOUT
    ) {
      dispatchFastpixQualityFailed(
        context,
        String(details),
        undefined,
        details
      );
    }

    // Handle specific fatal key system errors
    if (details === HlsApi().ErrorDetails.KEY_SYSTEM_SESSION_UPDATE_FAILED) {
      showError(
        context,
        "A DRM (Digital Rights Management) error occurred. The playback session cannot continue due to a session update failure."
      );
      return;
    }

    if (details === HlsApi().ErrorDetails.BUFFER_STALLED_ERROR) {
      showLoader(context); // Show loader if buffering stalls
      return;
    }

    if (details.startsWith("key")) {
      showError(
        context,
        "A DRM (Digital Rights Management) error occurred. Please check your drm-token or token for the stream."
      );
      return;
    }

    if (details === HlsApi().ErrorDetails.FRAG_LOAD_ERROR) {
      fatalFragLoadCheck = true;
      showError(
        context,
        "An error occurred while loading a fragment. Please try refreshing the page."
      );
      context.hls.destroy();
    } else if (
      details === HlsApi().ErrorDetails.LEVEL_LOAD_ERROR ||
      details === HlsApi().ErrorDetails.LEVEL_EMPTY_ERROR
    ) {
      showError(
        context,
        "An Error occurred while loading the stream. Please try refreshing the page."
      );
    } else if (details === HlsApi().ErrorDetails.LEVEL_LOAD_TIMEOUT) {
      context.hls.destroy();
      showError(
        context,
        "An error occurred while loading the stream. Please try refreshing the page."
      );
    } else if (
      details === HlsApi().ErrorDetails.AUDIO_TRACK_LOAD_TIMEOUT ||
      details === HlsApi().ErrorDetails.MANIFEST_PARSING_ERROR
    ) {
      showError(
        context,
        "An error occurred while loading the video. Please try refreshing the page."
      );
      context.hls.destroy();
    } else {
      showError(
        context,
        "An error occurred while loading the video. Playback session cannot continue, try refreshing the page."
      );
      context.hls.destroy();
    }
  }

  function mediaErrorHandlingNonFatal(context: any, fatal: boolean, type: any) {
    // Handle media errors (buffering, stalling, etc.)
    if (type === HlsApi().ErrorTypes.MEDIA_ERROR) {
      if (fatal === true) {
        showError(
          context,
          "A problem occurred while buffering media. Playback cannot continue."
        );
      }
      // Non-fatal media errors (e.g. BUFFER_STALLED_ERROR on every stall) are
      // handled by hls.js's gap/stall controller. A startLoad() per stall
      // restarted every loader and re-requested playlists on each hiccup.
    }

    // Handle network errors
    if (type === HlsApi().ErrorTypes.NETWORK_ERROR) {
      if (!navigator.onLine && !networkErrorLogged) {
        showError(
          context,
          "You are offline. Please connect to a network to continue watching."
        );
        networkErrorLogged = true;
      } else {
        networkErrorLogged = false;
        // Non-fatal: hls.js is already retrying with its own backoff, so do
        // nothing. Calling startLoad() here restarted every loader at once:
        // each failed live playlist request fired a new one immediately, a
        // self-sustaining storm that ended in net::ERR_INSUFFICIENT_RESOURCES
        // and Chrome CPU spikes. Fatal live errors go through liveRetry().
      }
    }
  }

  // ── Live: retry fatal errors in place instead of asking for a reload ──
  // Exponential backoff (1s, 2s, 4s, 8s, 16s ≈ 31s) with the loader up; once
  // the threshold is passed the normal error UI is shown. Any buffered
  // fragment resets the count, so later hiccups get the full budget again.
  const hls = context.hls;
  const H = HlsApi();
  let liveRetryAttempt = 0;
  let liveRetryTimer: ReturnType<typeof setTimeout> | null = null;
  /** The error being retried, or held until the connection returns. */
  let liveRetryEvent: any = null;
  let liveRecovering = false;
  let liveHasPlayed = false;
  /** Offline message shown because requests fail, not by an offline event. */
  let liveConnectionLost = false;

  const clearConnectionLost = () => {
    if (!liveConnectionLost) return;
    liveConnectionLost = false;
    hideError(context);
    if (context.awaitingPlayback) showLoader(context);
  };

  /**
   * The request never got an answer. navigator.onLine can't be trusted for
   * this: it stays true behind a VPN or virtual network adapter, and while
   * DevTools throttling is on. Only once the stream has played, so a blocked
   * or misconfigured stream still ends in an error.
   */
  const isConnectionFailure = (event: any): boolean =>
    liveHasPlayed &&
    event.type === H.ErrorTypes.NETWORK_ERROR &&
    !event.response?.code &&
    /Load(Error|TimeOut)$/.test(String(event.details ?? ""));

  const isUnrecoverable = (event: any): boolean => {
    const code = event?.response?.code;
    if (code === 401 || code === 403) return true; // bad/expired token
    const details = String(event?.details ?? "");
    if (/^key/i.test(details)) return true; // DRM / key system
    // Nothing has played: nobody is streaming. Once it has, a missing playlist
    // is more likely a brief encoder or CDN hiccup and worth retrying.
    if (!liveHasPlayed && isLivePlaylistGone(event)) return true;
    return /INCOMPATIBLE_CODECS/i.test(details);
  };

  /**
   * After an outage about as long as the live window, the new playlist shares
   * no segments with the old one. hls.js can then place audio on the wrong
   * timeline and never load it, leaving the player buffering for good. Loading
   * the source again rebuilds both timelines at the live edge.
   */
  const reloadLiveSource = () => {
    const level = hls.autoLevelEnabled ? -1 : hls.loadLevel;
    const audio = hls.audioTracks?.[hls.audioTrack];
    if (level >= 0) {
      hls.once(H.Events.MANIFEST_PARSED, () => {
        hls.loadLevel = level;
      });
    }
    if (audio && hls.audioTracks.length > 1) {
      hls.once(H.Events.AUDIO_TRACKS_UPDATED, () => {
        const index = hls.audioTracks.findIndex(
          (t: any) => t.name === audio.name && t.lang === audio.lang
        );
        if (index >= 0) hls.audioTrack = index;
      });
    }
    // Swapping the source stops playback without a `pause` event; this makes
    // onFragBuffered resume it.
    if (!context.video.paused) context.awaitingPlayback = true;
    liveEndSN = null;
    installCodecFilter(context); // as before every loadSource
    hls.loadSource(hls.url);
  };

  /** Last segment number of the newest live playlist, per loaded source. */
  let liveEndSN: number | null = null;
  const onLiveLevelLoaded = (_name: string, data: any) => {
    const details = data?.details;
    clearConnectionLost();
    if (!details?.live) return;
    const previousEndSN = liveEndSN;
    liveEndSN = details.endSN;
    if (previousEndSN === null || details.startSN <= previousEndSN) return;
    // Back after a long gap. Wait for hls.js to finish this event first. Until
    // now the buffered video kept playing; nothing in it can be continued.
    setTimeout(() => {
      if (context.hls !== hls || !hls.url) return;
      liveRecovering = true;
      showLoader(context);
      reloadLiveSource();
    }, 0);
  };

  const recoverLive = (event: any) => {
    if (context.hls !== hls) return; // instance replaced or destroyed
    try {
      if (event.type === H.ErrorTypes.MEDIA_ERROR) {
        hls.recoverMediaError();
      } else if (
        event.type === H.ErrorTypes.NETWORK_ERROR &&
        hls.levels?.length
      ) {
        hls.startLoad(-1); // playlists known: resume loading at live edge
      } else if (hls.url) {
        reloadLiveSource(); // manifest never arrived: fetch it again
      }
    } catch {
      /* next error, if any, comes back through liveRetry */
    }
  };

  /** Returns true when the error was taken over by a scheduled retry. */
  const liveRetry = (event: any): boolean => {
    if (streamType === "on-demand" || !event.fatal) return false;
    if (isUnrecoverable(event)) return false;
    if (!navigator.onLine) {
      // Retrying is pointless and the normal error path destroys hls.js, so
      // hold the error. The offline message stays up until handleOnline.
      if (liveRetryTimer) clearTimeout(liveRetryTimer);
      liveRetryTimer = null;
      liveRetryEvent = event;
      return true;
    }
    if (liveRetryTimer) return true; // a retry is already pending
    const connectionFailure = isConnectionFailure(event);
    if (!connectionFailure && liveConnectionLost) {
      // The server answers again, if only with an error: that gets its own
      // full set of retries.
      clearConnectionLost();
      liveRetryAttempt = 0;
    }
    let delay = LIVE_RETRY_BASE_MS * 2 ** liveRetryAttempt;
    if (connectionFailure) {
      // Keep trying for as long as the connection is down, so playback comes
      // back by itself. The first retry is silent, in case it was a blip.
      delay = Math.min(delay, LIVE_RECONNECT_MAX_MS);
      if (liveRetryAttempt > 0 && !liveConnectionLost) {
        liveConnectionLost = true;
        showError(context, OFFLINE_MESSAGE);
      }
    } else if (liveRetryAttempt >= LIVE_RETRY_MAX) {
      return false;
    }
    liveRetryAttempt++;
    if (context.debugAttribute) {
      // Indirect ref so the build's `drop: ["console"]` keeps this log.
      globalThis.console?.warn(
        `[fastpix-player] live ${event.details}: retry ${liveRetryAttempt} in ${delay}ms`
      );
    }
    showLoader(context);
    liveRecovering = true;
    liveRetryEvent = event;
    liveRetryTimer = setTimeout(() => {
      liveRetryTimer = null;
      // Offline by now: keep the error for handleOnline.
      if (!navigator.onLine) return;
      liveRetryEvent = null;
      recoverLive(event);
    }, delay);
    return true;
  };

  /** Back online with a live error held or waiting: recover now. */
  const resumeLiveAfterOffline = (): boolean => {
    const event = liveRetryEvent;
    if (!event) return false;
    if (liveRetryTimer) clearTimeout(liveRetryTimer);
    liveRetryTimer = null;
    liveRetryEvent = null;
    liveRetryAttempt = 0; // the outage shouldn't use up the retries
    liveRecovering = true;
    liveConnectionLost = false;
    hideError(context);
    showLoader(context);
    recoverLive(event);
    return true;
  };

  const onFragBuffered = () => {
    liveHasPlayed = true;
    if (!liveRecovering) return;
    liveRecovering = false;
    liveRetryAttempt = 0;
    // recoverMediaError/loadSource can swap the MediaSource, which silently
    // cancels a pending play(). If the viewer was still waiting, resume.
    // Only after a live retry, so on-demand and playlist switches (which own
    // their play/pause through canplay) are never touched.
    if (context.awaitingPlayback && context.video.paused) {
      context.video.play().catch(() => {});
    }
  };
  if (streamType !== "on-demand") {
    hls.on(H.Events.FRAG_BUFFERED, onFragBuffered);
    hls.on(H.Events.LEVEL_LOADED, onLiveLevelLoaded);
  }

  // hls.js calls listeners with (event name, error data).
  const onHlsError = (_name: string, event: any) => {
    // Being retried in H.264 (codecSelection.ts installDrmCodecFallback).
    if (event.fpCodecFallback) return;
    // Live: keep the loader up and retry before showing any error.
    if (liveRetry(event)) return;
    // Specific messages first: showError keeps the first one it is given.
    if (streamType === "on-demand") {
      handleOnDemandErrors(context, event);
    } else {
      handleLiveStreamErrors(context, event);
    }

    if (event.fatal) {
      console.error("Fatal Hls error DD:", event.details);

      fatalErrorHandling(context, event.details);
    } else {
      keySystemErrorHandlingNonFatal(context, event.details);
    }

    if (streamType !== "on-demand") {
      mediaErrorHandlingNonFatal(context, event.fatal, event.type);
    }
  };
  hls.on(H.Events.ERROR, onHlsError);

  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);
  // Also unhook this instance's hls handlers, so a later setupErrorHandling
  // (new source on the same hls instance) doesn't stack a second retry loop.
  context.__fpHlsNetworkListenersTeardown = () => {
    window.removeEventListener("online", handleOnline);
    window.removeEventListener("offline", handleOffline);
    if (liveRetryTimer) clearTimeout(liveRetryTimer);
    liveRetryTimer = null;
    liveRetryEvent = null;
    try {
      hls.off(H.Events.ERROR, onHlsError);
      hls.off(H.Events.FRAG_BUFFERED, onFragBuffered);
      hls.off(H.Events.LEVEL_LOADED, onLiveLevelLoaded);
    } catch {
      /* instance already destroyed */
    }
  };
}

const LIVE_RETRY_MAX = 5;
const LIVE_RETRY_BASE_MS = 1000;
/** Longest wait between attempts while the connection is down. */
const LIVE_RECONNECT_MAX_MS = 5000;
const OFFLINE_MESSAGE =
  "You are currently offline. Please connect to a network to continue watching.";

// Function to handle on-demand errors
// Handle non-fatal key system (DRM) errors by attempting media recovery.
function keySystemErrorHandlingNonFatal(context: any, details: any) {
  if (details.startsWith("KEY_SYSTEM")) {
    showError(
      context,
      "A DRM error occurred, but the player is attempting to recover."
    );
    context.hls.recoverMediaError(); // Attempt recovery for non-fatal key system errors
  }
}

function handleOnDemandErrors(context: any, data: any) {
  // A licence server's status says nothing about the video itself.
  if (data.fatal && !isKeyError(data)) {
    if (data.response?.code === 404) {
      showError(
        context,
        "The video you are trying to access is not available."
      );
    } else if (data.response?.code === 500) {
      showError(
        context,
        "Server error while loading the video. Please try again later."
      );
    }
  }
}

/** DRM / key system errors have their own messages. */
function isKeyError(data: any): boolean {
  return /^key/i.test(String(data?.details ?? ""));
}

/** FastPix answers 400 ("stream is currently inactive") or 404 when off air. */
function isLivePlaylistGone(data: any): boolean {
  const D = HlsApi().ErrorDetails;
  const code = data?.response?.code;
  return (
    (code === 400 || code === 404) &&
    (data.details === D.MANIFEST_LOAD_ERROR ||
      data.details === D.LEVEL_LOAD_ERROR)
  );
}

// Function to handle live stream errors. Runs once retrying is over or
// pointless, so a missing playlist here means the stream is off air.
function handleLiveStreamErrors(context: any, data: any) {
  if (!data.fatal || isKeyError(data)) return;
  const code = data.response?.code;
  if (isLivePlaylistGone(data)) {
    showError(context, LIVE_INACTIVE_MESSAGE);
  } else if (code === 401 || code === 403) {
    showError(context, "Invalid token. Please check your access rights.");
  }
}

/**
 * For Shorts: choose startLevel from network when possible.
 * -1 = let ABR pick (better initial quality on good network).
 * 0 = start at lowest level (fastest time-to-first-frame on slow network).
 */
function getStartLevelForShorts(): number {
  const conn = (navigator as any).connection;
  if (!conn) return 0; // no API: prefer fastest start
  if (conn.saveData === true) return 0; // user asked for less data
  const effectiveType = (conn.effectiveType || "").toLowerCase();
  const downlink = typeof conn.downlink === "number" ? conn.downlink : 10;
  if (effectiveType === "slow-2g" || effectiveType === "2g") return 0;
  if (effectiveType === "3g" && downlink < 1) return 0;
  return -1; // 4g or decent 3g: let ABR choose
}

function initializeHLS(
  context: any,
  src: string | null,
  streamType: string | null
) {
  // Ensure the URL is correct and includes the cache-busting parameter only when needed
  const url = context.enableCacheBusting ? `${src}?t=${Date.now()}` : src;

  // Load HLS source using HLS.js
  if (HlsApi().isSupported()) {
    if (src && typeof src === "string") {
      context.hls.attachMedia(context.video);
      context.video.loop = !!context.loopAttribute;
      if (context.hasAttribute("autoplay-shorts")) {
        context.hls.startLevel = getStartLevelForShorts();
      }
      // Keep only the best codec this device decodes (codecSelection.ts), so
      // a dual-codec manifest loads one set of quality levels.
      context.videoCodecChoice = null;
      installCodecFilter(context);
      context.hls.loadSource(url);
    } else {
      console.warn("Stream URL is invalid or null:", src);
    }

    // Hide loading indicator when the fragment has been loaded (only when not auto-play; with auto-play we hide on ready state in VideoListeners)
    // Bound once per hls instance: playlist switches reuse the instance, and
    // re-adding these on every load stacked a copy per item, all running on
    // every fragment of a long session.
    const hlsAny = context.hls as any;
    if (!hlsAny.__fpLoaderHooksBound) {
      hlsAny.__fpLoaderHooksBound = true;
      const hideIfNotAutoplay = () => {
        const autoplayAttrs =
          context.hasAttribute("auto-play") ||
          context.hasAttribute("autoplay-shorts") ||
          context.hasAttribute("loop-next");
        if (!autoplayAttrs) hideLoaderWhenIdle(context);
      };
      context.hls.on(HlsApi().Events.FRAG_LOADED, hideIfNotAutoplay);
      context.hls.on(HlsApi().Events.FRAG_BUFFERED, hideIfNotAutoplay);
    }

    // Tears down the previous call's handlers first, so these don't stack.
    setupErrorHandling(context, streamType);
  } else if (context.video.canPlayType("application/vnd.apple.mpegurl")) {
    // Safari or other native HLS-supporting browsers
    if (context.debugAttribute) {
      console.log("Using native HLS support (Safari)");
      console.log("DRM configuration for Safari:", context.config.drmSystems);
    }

    // Set up Safari FairPlay DRM handling
    setupSafariFairPlayDRM(context);

    context._src = url;
    context.video.src = url;
    context.video.loop = !!context.loopAttribute;
  } else {
    // Handle case where HLS is not supported in the browser
    showError(
      context,
      "HLS is not supported, and the browser does not support the HLS format."
    );
  }
}

function hlsListeners(context: any) {
  installDrmKeySystemPreference(context);
  context.hls.on(HlsApi().Events.RECOVERED, () => {
    hideError(context);
  });
  // Do not attachMedia again on MANIFEST_PARSED: initializeHLS already attached
  // it before loadSource. A second attach makes hls.js detach first, which
  // clears video.src and calls load(). That silently rejects a pending play()
  // with AbortError (no `pause` event), so a play click made before the
  // manifest arrived left the video paused behind a spinner.
}

function parseKeyAttributes(manifestText: string) {
  const keyLines = manifestText
    .split("\n")
    .filter((line) => line.startsWith("#EXT-X-KEY"));
  return keyLines.map((line) => extractKeyAttributes(line));
}

function extractKeyAttributes(line: string) {
  const keyAttributes: any = {};
  const attributes = line.substring("#EXT-X-KEY:".length).split(",");
  attributes.forEach((attribute) => {
    const [key, value] = attribute.split("=");
    if (value) {
      keyAttributes[key.trim()] = value.replace(/^"(.*)"$/, "$1"); // Remove quotes
    }
  });
  return keyAttributes;
}

function handleHlsQualityAndTrackSetup(context: any) {
  context.hls.on(
    HlsApi().Events.MANIFEST_PARSED,
    (_: any, data: { levels: any; audioTracks: any; subtitleTracks: any }) => {
      context._lastQualityEmitLoadedId = null;

      let levelsRetrieved = data.levels;
      const subtitleTracks = data.subtitleTracks;

      context.audioTracksRetrieved = data.audioTracks;

      const renditionOrderAttr = context.getAttribute("rendition-order");
      const levels =
        renditionOrderAttr === "desc"
          ? [...levelsRetrieved].reverse()
          : levelsRetrieved;

      // Do not override startLevel: let ABR choose so playback starts as soon as possible.
      // When network improves, hls.js (nextLevel = -1) will switch to higher quality automatically.
      setupResolutionUI(context, levels);
      setupAudioTracksUI(context, audioTracksInGroup(context));
      setupAudioTracks(context); // Populate player.audioTracks with formatted track info
      setupSubtitleButton(context, subtitleTracks);
      setupResolutionMenuButton(context);
      // Auto is always highlighted by default.
      // Only a manual user click on a rendition button changes the highlight.

      // Emit fastpixtracksready event so external UIs know tracks are available
      try {
        const { audioTracks, currentAudioTrackId } =
          getFormattedAudioTracks(context);
        const { subtitleTracks: formattedSubtitles, currentSubtitleTrackId } =
          getFormattedSubtitleTracks(context);
        const currentAudioTrackLoaded = Array.isArray(audioTracks)
          ? (audioTracks.find((t: any) => t?.isCurrent) ?? null)
          : null;
        const currentSubtitleLoaded = Array.isArray(formattedSubtitles)
          ? (formattedSubtitles.find((t: any) => t?.isCurrent) ?? null)
          : null;

        context.dispatchEvent(
          new CustomEvent("fastpixtracksready", {
            detail: {
              audioTracks,
              subtitleTracks: formattedSubtitles,
              // Backward-compatible ids (numeric indices) – prefer the full objects below.
              currentAudioId: currentAudioTrackId,
              currentSubtitleId: currentSubtitleTrackId,
              // Preferred: full current track objects
              currentAudioTrackLoaded,
              currentSubtitleLoaded,
            },
          })
        );
      } catch (e) {
        console.warn("fastpixtracksready event emission failed:", e);
      }

      try {
        dispatchFastpixQualityLevelsReady(context);
        dispatchFastpixQualityChange(context);
      } catch (e) {
        console.warn("fastpix quality events emission failed:", e);
      }
    }
  );

  context.hls.on(HlsApi().Events.LEVEL_SWITCHED, (_event: any, data: any) => {
    // The menu was built before a level loaded; rebuild it if playback settled
    // on the other codec of a dual-codec ("plus") manifest.
    if (
      context.qualityLevelsAll &&
      codecFamily(context.hls.levels?.[data?.level]) !==
        context.qualityCodecFamily
    ) {
      setupResolutionUI(context, context.qualityLevelsAll);
      dispatchFastpixQualityLevelsReady(context);
    }
    dispatchFastpixQualityChange(context);
  });

  // hls.js fills `hls.audioTracks` (and re-numbers it) when a level picks an
  // audio group, so the menu built at MANIFEST_PARSED must follow it.
  let audioGroupSeen = false;
  context.hls.on(HlsApi().Events.AUDIO_TRACKS_UPDATED, () => {
    if (!audioGroupSeen) {
      audioGroupSeen = true;
      const preferred = audioIndexFromAttribute(
        context,
        audioTracksInGroup(context)
      );
      if (preferred >= 0 && context.hls.audioTrack !== preferred) {
        try {
          context.hls.audioTrack = preferred;
        } catch {
          /* ignore */
        }
      }
    }
    rebuildAudioMenuUI(context);
  });
  // AUDIO_TRACKS_UPDATED fires before hls.js re-picks the track in the new
  // group (audioTrack is -1 then); re-mark the active row once it has.
  context.hls.on(HlsApi().Events.AUDIO_TRACK_SWITCHING, () => {
    rebuildAudioMenuUI(context);
  });

  context.hls.on(HlsApi().Events.BUFFER_FLUSHED, () =>
    handleBufferFlushed(context)
  );
}

function setupResolutionUI(context: any, allLevels: any) {
  // "plus" media list every rendition twice, in H.264 and H.265, at the same
  // size and bandwidth. hls.js plays one codec per session, so the menu (and
  // the quality API) offers only the levels in the codec being played.
  context.qualityLevelsAll = Array.isArray(allLevels) ? allLevels : [];
  context.qualityCodecFamily = playingCodecFamily(context);
  const levels = levelsInCodec(
    context.qualityLevelsAll,
    context.qualityCodecFamily
  );
  context.qualityLevelsOrdered = levels;

  // Clear previous resolution buttons to avoid duplicates
  if (context.resolutionMenu) {
    while (context.resolutionMenu.firstChild) {
      context.resolutionMenu.firstChild.remove();
    }
  }
  context.resolutionButtons = [];

  let levelsArray = levels.map((item: { height: any }) => item.height);

  // A single rendition leaves nothing to choose (Auto would play the same
  // one): no settings button. That includes "plus" media with one rendition
  // per codec. It comes back (below) when a later stream has several.
  if (levels.length <= 1) {
    context.resolutionMenuButton?.remove();
    if (context.resolutionMenu) context.resolutionMenu.style.display = "none";
    return;
  }

  if (levelsArray[0] === 0) {
    context.resolutionMenuButton.remove();
    context.pipButton.remove();
    return;
  }

  // Several renditions: restore the button if a previous single-rendition
  // source removed it, in its original place at the start of the row.
  const button = context.resolutionMenuButton;
  if (
    button &&
    context.bottomRightDiv &&
    !context.bottomRightDiv.contains(button)
  )
    context.bottomRightDiv.prepend(button);

  context.resolutionMenu.appendChild(
    createMenuHeader("Video quality", ResolutionIcon, () => {
      context.resolutionMenu.style.display = "none";
    })
  );

  context.autoResolutionButton = createResolutionButton("Auto", () => {
    applyQualityAuto(context);
    toggleResolutionMenu(context);
  });
  // Shown by the glass menu theme only.
  const recommended = documentObject.createElement("span");
  recommended.className = "qualityRecommended";
  recommended.textContent = "Recommended";
  context.autoResolutionButton.appendChild(recommended);

  context.resolutionMenu.appendChild(context.autoResolutionButton);
  // Every rendition gets a row. Renditions that share a resolution (e.g. two
  // 1080p at different bitrates) are told apart in words: lowest bitrate
  // "Standard", highest "High", any in between "Medium". The exact bitrate is
  // in the tooltip.
  const dims = levels.map(levelDimension);
  const notes = levels.map((level: any, index: number) => {
    const same = levels.filter((_: any, j: number) => dims[j] === dims[index]);
    if (same.length < 2) return "";
    const rate = (l: any) => l?.bitrate || 0;
    const rank = same.filter((l: any) => rate(l) < rate(level)).length;
    if (rank === same.length - 1) return "High";
    return rank === 0 ? "Standard" : "Medium";
  });
  context.resolutionButtons = levels.map((level: any, index: number) =>
    createResolutionButton(qualityLabel(level, notes[index]), () =>
      handleResolutionSwitch(context, index, dims[index])
    )
  );
  // Rows highest quality first, right under Auto. resolutionButtons stays
  // indexed by level for the quality API.
  levels
    .map((level: any, index: number) => ({ level, index }))
    .sort(
      (a: any, b: any) =>
        dims[b.index] - dims[a.index] ||
        (b.level?.bitrate || 0) - (a.level?.bitrate || 0)
    )
    .forEach(({ index }: any, position: number) => {
      const row = context.resolutionButtons[index];
      // Glass theme lists the top rows and folds the rest under
      // "More qualities" (the selected row always stays visible).
      row.classList.toggle("qualityMoreRow", position >= QUALITY_ROWS_SHOWN);
      context.resolutionMenu.appendChild(row);
    });
  if (levels.length > QUALITY_ROWS_SHOWN) {
    context.resolutionMenu.appendChild(createQualityMoreToggle(context));
  }

  setActiveButton(context.autoResolutionButton, [
    ...context.resolutionButtons,
    context.autoResolutionButton,
  ]);
}

// "avc1"/"avc3" → H.264 and "hvc1"/"hev1" → H.265; "" when the manifest has no CODECS.
function codecFamily(level: any): string {
  const codec = String(level?.videoCodec || "")
    .slice(0, 4)
    .toLowerCase();
  if (codec === "avc3") return "avc1";
  if (codec === "hev1") return "hvc1";
  return codec;
}

// The codec hls.js is playing, or the one it will start with.
function playingCodecFamily(context: any): string {
  const hls = context.hls;
  const index = hls?.loadLevel >= 0 ? hls.loadLevel : hls?.firstLevel;
  return codecFamily(hls?.levels?.[index]);
}

function levelsInCodec(levels: any[], family: string): any[] {
  if (!family) return levels;
  const same = levels.filter((level) => codecFamily(level) === family);
  return same.length ? same : levels;
}

// Label by the short side, so 9:16 video reads 480p/720p/1080p like 16:9.
function levelDimension(level: { height: any; width: any }) {
  return typeof level.height === "number" && level.height > level.width
    ? level.width
    : level.height;
}

// Rows the glass theme shows before "More qualities".
const QUALITY_ROWS_SHOWN = 7;

function createQualityMoreToggle(context: any) {
  const toggle = documentObject.createElement("button");
  toggle.type = "button";
  toggle.className = "qualityMoreToggle";
  const chevron = `<svg class="qualityMoreChevron" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>`;
  const render = () => {
    const expanded = context.resolutionMenu.classList.contains("expanded");
    toggle.innerHTML = `${chevron}<span>${expanded ? "Fewer qualities" : "More qualities"}</span>`;
    toggle.setAttribute("aria-expanded", String(expanded));
  };
  render();
  toggle.addEventListener("click", (event) => {
    event.stopPropagation();
    context.resolutionMenu.classList.toggle("expanded");
    render();
  });
  return toggle;
}

type QualityLabel = {
  name: string;
  badge: string;
  note: string;
  title: string;
};

// "1080p" with a small badge (HD, FHD, 2K, 4K) and, when several renditions
// share the resolution, "High"/"Medium". Exact bitrate in the tooltip.
function qualityLabel(level: any, note = ""): QualityLabel {
  const dim = levelDimension(level);
  const name = `${dim}p`;
  const detail =
    level?.bitrate > 0
      ? formatBitrate(level.bitrate)
      : `${level.width}×${level.height}`;
  return { name, badge: qualityBadge(dim), note, title: `${name} · ${detail}` };
}

function qualityBadge(dimension: number): string {
  if (dimension >= 2160) return "4K";
  if (dimension >= 1440) return "2K";
  if (dimension >= 1080) return "FHD";
  if (dimension >= 720) return "HD";
  return "";
}

function formatBitrate(bitsPerSecond: number) {
  return bitsPerSecond >= 1_000_000
    ? `${(bitsPerSecond / 1_000_000).toFixed(1)} Mbps`
    : `${Math.round(bitsPerSecond / 1000)} kbps`;
}

function createResolutionButton(
  label: QualityLabel | string,
  onClick: () => void
) {
  const plain = typeof label === "string";
  const { name, badge, note, title } = plain
    ? { name: label, badge: "", note: "", title: label }
    : label;
  const button = documentObject.createElement("button");
  button.className = "qualitySelectorButtons";
  // Two halves split at the row's centre: the resolution ends at the centre,
  // the badge starts there. "Auto" is centred across both.
  if (plain) button.classList.add("qualityPlain");
  const text = documentObject.createElement("span");
  text.className = "qualityName";
  text.textContent = name;
  button.appendChild(text);
  if (!plain) {
    const meta = documentObject.createElement("span");
    meta.className = "qualityMeta";
    if (badge) {
      const pill = documentObject.createElement("span");
      pill.className = "qualityBadge";
      pill.dataset.tier = badge;
      pill.textContent = badge;
      meta.appendChild(pill);
    }
    if (note) {
      const muted = documentObject.createElement("span");
      muted.className = "qualityNote";
      muted.textContent = note;
      meta.appendChild(muted);
    }
    button.appendChild(meta);
  }
  button.title = title;
  button.addEventListener("click", onClick);
  return button;
}

function handleResolutionSwitch(context: any, index: number, _height: any) {
  performManualQualitySwitch(context, index);

  setActiveButton(context.resolutionButtons[index], [
    ...context.resolutionButtons,
    context.autoResolutionButton,
  ]);

  toggleResolutionMenu(context);
  dispatchFastpixQualityChange(context);
}

/**
 * Track info shape returned by getAudioTracks / getSubtitleTracks.
 */
type TrackInfo = {
  id: number;
  label: string;
  language?: string;
  isDefault: boolean;
  isCurrent: boolean;
};

function normalizeTrackKey(label: string): string {
  return (label || "").toString().trim().toLowerCase();
}

/**
 * De-dupe tracks by label (case-insensitive), keeping order.
 * If duplicates exist, prefer the entry that isCurrent, otherwise keep the first.
 */
function dedupeByLabel(tracks: TrackInfo[]): TrackInfo[] {
  const out: TrackInfo[] = [];
  const posByKey = new Map<string, number>();
  for (const t of tracks) {
    const key = normalizeTrackKey(t.label);
    if (!key) {
      out.push(t);
      continue;
    }
    const existingPos = posByKey.get(key);
    if (existingPos === undefined) {
      posByKey.set(key, out.length);
      out.push(t);
      continue;
    }
    const existing = out[existingPos];
    // Prefer the current one if duplicates exist
    if (!existing.isCurrent && t.isCurrent) {
      out[existingPos] = t;
    }
  }
  return out;
}

/**
 * Helper: returns formatted audio tracks from HLS instance.
 * Used by player.getAudioTracks() to expose tracks to external UIs.
 */
// Match the optional default-audio-track attribute (by NAME, case-insensitive).
// Example: <fastpix-player default-audio-track="French">. Returns -1 if unset/unmatched.
function audioIndexFromAttribute(context: any, rawTracks: any[]): number {
  const defaultAudioName = context.getAttribute?.("default-audio-track");
  if (typeof defaultAudioName === "string" && defaultAudioName.trim()) {
    const key = defaultAudioName.trim().toLowerCase();
    return rawTracks.findIndex(
      (t: any) =>
        ((t?.name ?? "") as string).toString().trim().toLowerCase() === key
    );
  }
  return -1;
}

// Pick the default track index from manifest/attribute hints (no hls.audioTrack check):
// 1. default-audio-track attribute (by NAME, case-insensitive)
// 2. Otherwise the default track (default: true flag)
// 3. Otherwise a track named "default"
// 4. Otherwise index 0 (or -1 when there are no tracks)
function resolveDefaultAudioIndex(context: any, tracks: any[]): number {
  if (!Array.isArray(tracks) || tracks.length === 0) return -1;

  const byAttribute = audioIndexFromAttribute(context, tracks);
  if (byAttribute >= 0) return byAttribute;

  const byDefaultFlag = tracks.findIndex((t: any) => t?.default === true);
  if (byDefaultFlag >= 0) return byDefaultFlag;

  const byDefaultName = tracks.findIndex(
    (t: any) => (t?.name ?? "").toString().toLowerCase() === "default"
  );
  if (byDefaultName >= 0) return byDefaultName;

  return 0; // Fall back to first track
}

// Determine the current audio track index: prefer a valid hls.audioTrack,
// otherwise fall back to the manifest/attribute default.
function resolveCurrentAudioIndex(
  context: any,
  hlsAny: any,
  rawTracks: any[]
): number {
  if (typeof hlsAny?.audioTrack === "number" && hlsAny.audioTrack >= 0) {
    return hlsAny.audioTrack;
  }
  return resolveDefaultAudioIndex(context, rawTracks);
}

/**
 * Audio tracks the `hls.audioTrack` index refers to: the active audio group.
 * MANIFEST_PARSED lists every group (e.g. 3 languages x hi/med/lo = 9 tracks),
 * but hls.js indexes only the current group, so an index into the full list
 * (3 for the 2nd language) is rejected as "Invalid audio track id".
 * Before hls.js has chosen a group, use the first group of the manifest list.
 */
function audioTracksInGroup(context: any): any[] {
  const live = context.hls?.audioTracks;
  if (Array.isArray(live) && live.length > 0) return live;
  const all = context.audioTracksRetrieved;
  if (!Array.isArray(all) || all.length === 0) return [];
  const firstGroup = all[0]?.groupId;
  return firstGroup === undefined
    ? all
    : all.filter((t: any) => t?.groupId === firstGroup);
}

// Keep id as the underlying HLS index so it's stable even if we de-dupe display entries.
function toAudioTrackInfo(
  t: any,
  index: number,
  currentIndex: number
): TrackInfo {
  const lang = (t?.lang ?? "").toString().trim();
  return {
    id: index,
    label: (t?.name ?? "").toString().trim() || lang || `Track ${index + 1}`,
    language: lang || undefined,
    isDefault: !!t?.default,
    isCurrent: index === currentIndex,
  };
}

function getFormattedAudioTracks(context: any): {
  audioTracks: TrackInfo[];
  currentAudioTrackId: number | null;
} {
  const hlsAny: any = context.hls;
  const rawTracks = audioTracksInGroup(context);

  const currentIndex = resolveCurrentAudioIndex(context, hlsAny, rawTracks);

  const audioTracksAll: TrackInfo[] = rawTracks.map((t, index) =>
    toAudioTrackInfo(t, index, currentIndex)
  );

  const audioTracks = dedupeByLabel(audioTracksAll);
  const currentTrack = audioTracksAll.find((t) => t.isCurrent);
  const currentAudioTrackId = currentTrack ? currentTrack.id : null;

  return { audioTracks, currentAudioTrackId };
}

/**
 * Helper: returns formatted subtitle tracks from video.textTracks.
 * Used by player.getSubtitleTracks() to expose tracks to external UIs.
 */
function getFormattedSubtitleTracks(context: any): {
  subtitleTracks: TrackInfo[];
  currentSubtitleTrackId: number | null;
} {
  const video = context.video as HTMLVideoElement | undefined;
  if (!video?.textTracks) {
    return { subtitleTracks: [], currentSubtitleTrackId: null };
  }

  const tracks: TextTrack[] = Array.from(video.textTracks || []);
  const filtered = tracks
    .map((t, index) => ({ track: t, index }))
    .filter(
      ({ track }) => track.kind === "subtitles" || track.kind === "captions"
    );

  const subtitleTracks: TrackInfo[] = filtered.map(({ track, index }) => {
    const lang = (track.language || "").toString().trim();
    return {
      id: index,
      label:
        (track.label || lang || "").toString().trim() || `Track ${index + 1}`,
      language: lang || undefined,
      isDefault: track.mode === "showing",
      isCurrent: track.mode === "showing",
    };
  });

  const subtitleTracksDeduped = dedupeByLabel(subtitleTracks);
  const current = subtitleTracks.find((t) => t.isCurrent);
  const currentSubtitleTrackId = current ? current.id : null;

  return { subtitleTracks: subtitleTracksDeduped, currentSubtitleTrackId };
}

function setupAudioTracks(context: any) {
  const { audioTracks, currentAudioTrackId } = getFormattedAudioTracks(context);
  context.audioTracks = audioTracks;
  context.currentAudioTrackId = currentAudioTrackId;
}

/** Rebuild native audio menu buttons from current `hls.audioTrack` (e.g. after `setAudioTrack`). */
function rebuildAudioMenuUI(context: any) {
  if (!context?.audioMenu) return;
  setupAudioTracks(context);
  const { audioTracks: formattedAudioTracks } =
    getFormattedAudioTracks(context);
  context.audioMenu.innerHTML = "";
  context.audioMenu.appendChild(
    createMenuHeader("Audio", AudioIcon, () => {
      context.audioMenu.style.display = "none";
    })
  );
  const audioButtons = (formattedAudioTracks || []).map((t: TrackInfo) =>
    createAudioButton(context, t.label, t.id, !!t.isCurrent)
  );
  context.audioMenu.append(...audioButtons);

  const currentPos = (formattedAudioTracks || []).findIndex(
    (t: TrackInfo) => t?.isCurrent
  );
  if (currentPos >= 0 && audioButtons[currentPos]) {
    setActiveButton(audioButtons[currentPos], context.audioMenu.children);
  }

  context.audioMenuButton.style.display =
    (formattedAudioTracks || []).length > 1
      ? context.audioMenuButton.classList.add("audioMenuButtonShow")
      : context.audioMenuButton.classList.remove("audioMenuButtonShow");
}

function setupAudioTracksUI(context: any, audioTracks: any) {
  const defaultIndex = resolveDefaultAudioIndex(context, audioTracks);

  // Apply default selection (do not emit change event here)
  if (
    defaultIndex >= 0 &&
    Array.isArray(audioTracks) &&
    audioTracks.length > 0
  ) {
    try {
      context.hls.audioTrack = defaultIndex;
      // Ensure it's applied after internal state settles
      setTimeout(() => {
        runAfterNextPaint(() => {
          try {
            if (context.hls?.audioTrack !== defaultIndex)
              context.hls.audioTrack = defaultIndex;
          } catch {}
        });
      }, 0);
    } catch (error) {
      console.error("Error setting default audio track:", error);
    }
  }

  rebuildAudioMenuUI(context);
}

function fpAudioDebugLog(context: any, ...args: unknown[]) {
  try {
    if (context?.debugAttribute) {
      console.debug("[fastpix-audio]", ...args);
    }
  } catch {
    /* ignore */
  }
}

function logAudioSwitchLoaderDisplayTime(
  context: any,
  sessionId: number | null,
  ms: number,
  reason: string
) {
  fpAudioDebugLog(context, "audio-switch loader display time (ms)", {
    ms,
    sessionId,
    reason,
  });
}

/** Seconds since `__fpAudioSwitchT0`; only when `debug` is set. */
function logAudioSwitchElapsedSec(
  context: any,
  phase: string,
  extra?: Record<string, unknown>
) {
  const t0 = context?.__fpAudioSwitchT0;
  if (typeof t0 !== "number") return;
  const elapsedSec = Math.round((performance.now() - t0) / 10) / 100;
  fpAudioDebugLog(context, "audio-switch timing (s)", {
    phase,
    elapsedSec,
    ...extra,
  });
}

/** One-line summary at end of a switch (debug only). Clears `__fpAudioSwitchMeta`. */
function logAudioSwitchTotalDurationSummary(
  context: any,
  path: "lightweight" | "heavy" | "lightweight-fallback" | "heavy-fallback"
) {
  const t0 = context?.__fpAudioSwitchT0;
  if (typeof t0 !== "number") return;
  const totalSec = Math.round((performance.now() - t0) / 10) / 100;
  const meta = context.__fpAudioSwitchMeta as
    | { from?: number; to?: number }
    | undefined;
  fpAudioDebugLog(
    context,
    "audio-switch TOTAL duration (request → this point)",
    {
      totalSec,
      path,
      fromTrackIndex: meta?.from,
      toTrackIndex: meta?.to,
    }
  );
  context.__fpAudioSwitchMeta = undefined;
}

/** Only call `play()` after an audio switch if playback was not paused when the switch was requested. */
function audioSwitchResumeIfWasPlaying(context: any, vid?: HTMLVideoElement) {
  const v = vid ?? (context?.video as HTMLVideoElement | undefined);
  if (!v || context?.__fpAudioSwitchUserHadPaused) return;
  v.play().catch(() => {});
}

/** One loader for the whole audio-switch operation; `showLoader` already no-ops if visible. */
function beginAudioTrackSwitchLoader(context: any): number {
  clearTimeout(context.__fpAudioSwitchHideTimer);
  context.__fpAudioSwitchSession = (context.__fpAudioSwitchSession || 0) + 1;
  const id = context.__fpAudioSwitchSession;
  showLoader(context);
  context.__fpAudioSwitchLoaderShownAt = performance.now();
  return id;
}

function scheduleEndAudioTrackSwitchLoader(context: any, sessionId: number) {
  if (sessionId < 0) return;
  clearTimeout(context.__fpAudioSwitchHideTimer);
  context.__fpAudioSwitchHideTimer = setTimeout(() => {
    runAfterNextPaint(() => {
      if (context.__fpAudioSwitchSession !== sessionId) return;
      const t0 = context.__fpAudioSwitchLoaderShownAt;
      if (typeof t0 === "number") {
        logAudioSwitchLoaderDisplayTime(
          context,
          sessionId,
          Math.round(performance.now() - t0),
          "hide-after-switch"
        );
        context.__fpAudioSwitchLoaderShownAt = undefined;
      } else {
        logAudioSwitchLoaderDisplayTime(
          context,
          sessionId,
          0,
          "hide-after-switch (no show timestamp)"
        );
      }
      hideLoader(context);
      logAudioSwitchElapsedSec(
        context,
        "switch-complete (heavy: ui-loader-hidden)",
        {
          sessionId,
          note: "elapsed since switch-requested; includes 280ms post-SWITCHED debounce",
        }
      );
      const outcome = context.__fpAudioSwitchOutcomePath ?? "heavy";
      context.__fpAudioSwitchOutcomePath = undefined;
      logAudioSwitchTotalDurationSummary(
        context,
        outcome === "heavy-fallback" ? "heavy-fallback" : "heavy"
      );
      context.__fpAudioSwitchT0 = undefined;
      context.__fpAudioSwitchUserHadPaused = undefined;
    });
  }, 280);
}

/** Same idea as hls.js internal `useAlternateAudio`: separate audio rendition vs muxed main. */
function audioTrackIsAlternate(hlsAny: any, trackIndex: number): boolean {
  try {
    const tracks = hlsAny?.audioTracks;
    const t = Array.isArray(tracks) ? tracks[trackIndex] : null;
    const url = t?.url as string | undefined;
    if (!url) return false;
    const levelUri = hlsAny?.loadLevelObj?.uri;
    return url !== levelUri;
  } catch {
    return false;
  }
}

/**
 * Switch audio the way that keeps sound playing.
 * `hls.audioTrack = n` empties the whole audio buffer before the new language
 * arrives. Safari keeps the video running through that gap, and once its audio
 * buffer has run dry it can stay silent until the next seek. While playing
 * between two separate audio renditions, use hls.js's smooth switch instead:
 * current audio keeps playing and is replaced just ahead of the playhead.
 * Paused, or to/from audio muxed in the video, switch immediately.
 */
function applyAudioTrackSwitch(context: any, index: number): void {
  const hlsAny = context?.hls as any;
  if (!hlsAny) return;
  const vid = context?.video as HTMLVideoElement | undefined;
  const playing = !!vid && !vid.paused && !vid.ended && vid.readyState > 2;
  const current = hlsAny.audioTrack;
  const smooth =
    playing &&
    "nextAudioTrack" in hlsAny &&
    typeof current === "number" &&
    current >= 0 &&
    audioTrackIsAlternate(hlsAny, current) &&
    audioTrackIsAlternate(hlsAny, index);
  fpAudioDebugLog(context, "audio switch mode", {
    from: current,
    to: index,
    mode: smooth ? "smooth" : "immediate",
  });
  if (smooth) {
    hlsAny.nextAudioTrack = index;
  } else {
    hlsAny.audioTrack = index;
  }
}

/**
 * Heavy recovery (blocking loader, hold, directResume/startLoad) is only needed when leaving
 * separate-audio rendition for muxed-in-video main (hls.js `altToMain`). For alternate↔alternate
 * (e.g. default URL + Bengali URL), both look “alternate” vs level URI — use lightweight path.
 */
function shouldUseLightweightAudioTrackSwitchPath(
  hlsAny: HlsInstanceType | null | undefined,
  previousAudioTrackId: number | undefined,
  expectedAudioTrackId: number
): boolean {
  const h = hlsAny as any;
  if (!h || expectedAudioTrackId < 0) return true;
  const leavingAlternate =
    typeof previousAudioTrackId === "number" &&
    previousAudioTrackId >= 0 &&
    audioTrackIsAlternate(h, previousAudioTrackId);
  const altToMain =
    leavingAlternate && !audioTrackIsAlternate(h, expectedAudioTrackId);
  return !altToMain;
}

/**
 * Single imperceptible seek + play — avoids stacked seeks that make audio “stutter”.
 * Does not call `hls.startLoad()`.
 */
function nudgeVideoElementOnly(context: any): void {
  const vid = context?.video as HTMLVideoElement | undefined;
  if (!vid || !Number.isFinite(vid.currentTime) || vid.paused) return;
  try {
    const t = vid.currentTime;
    const d = vid.duration;
    const bump = t + 0.001;
    vid.currentTime =
      Number.isFinite(d) && bump >= d ? Math.max(0, t - 0.001) : bump;
  } catch {
    /* ignore */
  }
  requestAnimationFrame(() => {
    vid.play().catch(() => {});
  });
}

const FP_DIRECT_RESUME_THROTTLE_MS = 380;

/**
 * One `startLoad` at the playhead as soon as hls begins a track change
 * (`AUDIO_TRACK_SWITCHED` fires only after buffers are ready, often ~0.5–2s later).
 */
function kickHlsLoadAtPlayhead(context: any): void {
  const hlsAny = context?.hls;
  const vid = context?.video as HTMLVideoElement | undefined;
  if (!hlsAny || !vid || !Number.isFinite(vid.currentTime)) return;
  try {
    if (typeof hlsAny.startLoad === "function") {
      hlsAny.startLoad(vid.currentTime, true);
    }
  } catch {
    /* ignore */
  }
}

/**
 * `startLoad` restarts network controllers; calling it on every BUFFER_FLUSHED/nudge
 * delays `AUDIO_TRACK_SWITCHED` and real audio by seconds. Throttle bursts; use
 * `force` when hls has finished the switch (AUDIO_TRACK_SWITCHED).
 */
function directResumePlaybackAfterAudioTrackChange(
  context: any,
  force?: boolean
): void {
  const hlsAny = context?.hls;
  const vid = context?.video as HTMLVideoElement | undefined;
  if (!hlsAny || !vid || !Number.isFinite(vid.currentTime)) {
    fpAudioDebugLog(context, "directResume: skip (no hls/video/time)");
    return;
  }

  const now = Date.now();
  const last = context.__fpDirectResumeAt ?? 0;
  if (!force && now - last < FP_DIRECT_RESUME_THROTTLE_MS) {
    fpAudioDebugLog(context, "directResume: throttled, video nudge only");
    nudgeVideoElementOnly(context);
    return;
  }
  context.__fpDirectResumeAt = now;

  const tick = (label: string, withStartLoad: boolean) => {
    if (!Number.isFinite(vid.currentTime)) return;
    const ct = vid.currentTime;
    fpAudioDebugLog(context, `directResume: ${label}`, {
      t: ct,
      muted: vid.muted,
      paused: vid.paused,
      hlsAudioTrack: hlsAny.audioTrack,
      force: !!force,
      withStartLoad,
    });
    if (withStartLoad) {
      try {
        if (typeof hlsAny.startLoad === "function") {
          hlsAny.startLoad(ct, true);
        }
      } catch (e) {
        fpAudioDebugLog(context, "directResume: startLoad error", e);
      }
    }
    if (vid.paused) return;
    try {
      const d = vid.duration;
      const bump = ct + 0.001;
      vid.currentTime =
        Number.isFinite(d) && bump >= d ? Math.max(0, ct - 0.001) : bump;
    } catch {
      /* ignore */
    }
    vid.play().catch(() => {});
  };

  queueMicrotask(() => tick("1", true));
  setTimeout(() => runAfterNextPaint(() => tick("2", false)), force ? 90 : 55);
}

/**
 * Register before `hls.audioTrack = …`. Nudges after `AUDIO_TRACK_SWITCHED`.
 * Alternate → muxed main: hls.js often emits SWITCHED only after BUFFER_FLUSHED,
 * so it can arrive after 1s; we keep listening + BUFFER_FLUSHED nudge + late fallbacks.
 */
function nudgePlaybackAfterAudioTrackSwitch(
  context: any,
  hls: HlsInstanceType | null | undefined,
  expectedAudioTrackId: number,
  previousAudioTrackId?: number
): void {
  const vid = context?.video as HTMLVideoElement | undefined;
  const hlsInstance =
    hls !== undefined && hls !== null
      ? hls
      : (context?.hls as HlsInstanceType | undefined);

  if (
    !vid ||
    !Number.isFinite(vid.currentTime) ||
    !hlsInstance ||
    typeof (hlsInstance as any).on !== "function" ||
    typeof (hlsInstance as any).off !== "function" ||
    expectedAudioTrackId < 0
  ) {
    fpAudioDebugLog(
      context,
      "nudge: skip register (missing deps or invalid id)"
    );
    return;
  }

  // Any switch away from an alternate rendition can involve buffer flush + delayed SWITCHED.
  const leavingAlternate =
    typeof previousAudioTrackId === "number" &&
    previousAudioTrackId >= 0 &&
    audioTrackIsAlternate(hlsInstance, previousAudioTrackId);
  const altToMain =
    leavingAlternate &&
    !audioTrackIsAlternate(hlsInstance, expectedAudioTrackId);
  const lightweightAudioSwitch = !altToMain;

  const runNudgeWave = (reason: string) => {
    fpAudioDebugLog(context, `nudge wave (${reason})`, {
      muted: vid.muted,
      paused: vid.paused,
    });
    if (vid.paused) {
      directResumePlaybackAfterAudioTrackChange(context, true);
      return;
    }
    nudgeVideoElementOnly(context);
  };

  const prevCleanup = context.__fpAudioTrackSwitchNudgeCleanup as
    | (() => void)
    | undefined;
  if (typeof prevCleanup === "function") {
    try {
      prevCleanup();
    } catch {
      /* ignore */
    }
  }

  context.__fpAudioSwitchUserHadPaused = vid.paused;
  if (context.__fpAudioSwitchHoldActive) {
    context.__fpAudioSwitchHoldActive = false;
    audioSwitchResumeIfWasPlaying(context, vid);
  }

  const switchUiSession = lightweightAudioSwitch
    ? -1
    : beginAudioTrackSwitchLoader(context);

  context.__fpAudioSwitchT0 = performance.now();
  context.__fpAudioSwitchSwitchingAt = undefined;
  context.__fpAudioSwitchMeta = {
    from: previousAudioTrackId,
    to: expectedAudioTrackId,
  };
  fpAudioDebugLog(context, "audio-switch timing (s)", {
    phase: "switch-requested",
    elapsedSec: 0,
    from: previousAudioTrackId,
    to: expectedAudioTrackId,
    lightweightAudioSwitch,
    altToMain,
  });

  let settled = false;
  let didSwitchingKick = false;
  let fallbackMidTimer: ReturnType<typeof setTimeout> | undefined;
  let fallbackFinalTimer: ReturnType<typeof setTimeout> | undefined;

  const onSwitching = (_: string, data: { id?: number; name?: string }) => {
    if (settled || didSwitchingKick) return;
    const evId = data?.id;
    const hlsAt = hlsInstance.audioTrack;
    if (evId != expectedAudioTrackId && hlsAt != expectedAudioTrackId) {
      return;
    }
    didSwitchingKick = true;
    context.__fpAudioSwitchSwitchingAt = performance.now();
    logAudioSwitchElapsedSec(context, "hls-AUDIO_TRACK_SWITCHING", {
      id: evId,
      name: data?.name,
    });
    if (lightweightAudioSwitch) {
      fpAudioDebugLog(
        context,
        "AUDIO_TRACK_SWITCHING: lightweight — no early startLoad (hls default)"
      );
      return;
    }
    fpAudioDebugLog(
      context,
      "AUDIO_TRACK_SWITCHING: early startLoad at playhead"
    );
    kickHlsLoadAtPlayhead(context);
  };

  const onAltToMainBufferFlushed = () => {
    try {
      hlsInstance.off(HlsApi().Events.BUFFER_FLUSHED, onAltToMainBufferFlushed);
    } catch {
      /* ignore */
    }
    if (settled) return;
    if (hlsInstance.audioTrack != expectedAudioTrackId) return;
    fpAudioDebugLog(context, "BUFFER_FLUSHED after alt→main, nudge");
    logAudioSwitchElapsedSec(context, "hls-BUFFER_FLUSHED (alt→main only)", {
      altToMain,
    });
    // Hold + loader only when rebuilding muxed-in-main audio after leaving a separate
    // audio rendition — not for alternate↔alternate (both tracks can look "alternate").
    if (altToMain && !vid.paused && !context.__fpAudioSwitchHoldActive) {
      context.__fpAudioSwitchHoldActive = true;
      context.__fpAudioSwitchHoldTime = vid.currentTime;
      fpAudioDebugLog(
        context,
        "hold: pause playhead while main audio buffer rebuilds (avoids silent skip)"
      );
      showLoader(context);
      vid.pause();
    }
    runNudgeWave("buffer-flushed");
    queueMicrotask(() => {
      kickHlsLoadAtPlayhead(context);
      directResumePlaybackAfterAudioTrackChange(context, true);
    });
  };

  const cleanup = () => {
    if (settled) return;
    settled = true;
    context.__fpAudioSwitchSwitchingAt = undefined;
    try {
      hlsInstance.off(HlsApi().Events.AUDIO_TRACK_SWITCHING, onSwitching);
    } catch {
      /* ignore */
    }
    try {
      hlsInstance.off(HlsApi().Events.AUDIO_TRACK_SWITCHED, onSwitched);
    } catch {
      /* ignore */
    }
    try {
      hlsInstance.off(HlsApi().Events.BUFFER_FLUSHED, onAltToMainBufferFlushed);
    } catch {
      /* ignore */
    }
    if (fallbackMidTimer !== undefined) {
      clearTimeout(fallbackMidTimer);
    }
    if (fallbackFinalTimer !== undefined) {
      clearTimeout(fallbackFinalTimer);
    }
    if (context.__fpAudioTrackSwitchNudgeCleanup === cleanupRef) {
      context.__fpAudioTrackSwitchNudgeCleanup = undefined;
    }
  };

  const cleanupRef = () => {
    cleanup();
  };

  const onSwitched = (_: string, data: { id?: number; name?: string }) => {
    const evId = data?.id;
    const hlsAt = hlsInstance.audioTrack;
    if (evId != expectedAudioTrackId && hlsAt != expectedAudioTrackId) {
      fpAudioDebugLog(context, "AUDIO_TRACK_SWITCHED ignored", {
        evId,
        hlsAt,
        expected: expectedAudioTrackId,
        name: data?.name,
      });
      return;
    }
    fpAudioDebugLog(context, "AUDIO_TRACK_SWITCHED matched", {
      evId,
      hlsAt,
      expected: expectedAudioTrackId,
      muted: vid.muted,
    });
    logAudioSwitchElapsedSec(context, "hls-AUDIO_TRACK_SWITCHED", {
      id: evId,
      name: data?.name,
    });
    const tSwitching = context.__fpAudioSwitchSwitchingAt as number | undefined;
    if (typeof tSwitching === "number") {
      const engineWindowSec =
        Math.round((performance.now() - tSwitching) / 10) / 100;
      fpAudioDebugLog(
        context,
        "audio-switch HLS window (SWITCHING→SWITCHED, mux-equivalent)",
        {
          engineWindowSec,
          id: evId,
          name: data?.name,
        }
      );
    }
    cleanup();
    rebuildAudioMenuUI(context);
    if (context.__fpAudioSwitchHoldActive) {
      context.__fpAudioSwitchHoldActive = false;
      const holdT = context.__fpAudioSwitchHoldTime;
      if (typeof holdT === "number" && Number.isFinite(holdT)) {
        try {
          vid.currentTime = holdT;
        } catch {
          /* ignore */
        }
      }
      fpAudioDebugLog(context, "hold: resume after audio track ready");
    }
    if (lightweightAudioSwitch) {
      fpAudioDebugLog(
        context,
        "AUDIO_TRACK_SWITCHED: lightweight path (no loader / no directResume)"
      );
      logAudioSwitchLoaderDisplayTime(
        context,
        null,
        0,
        "lightweight-no-loader"
      );
      logAudioSwitchElapsedSec(context, "switch-complete (lightweight total)", {
        note: "no blocking loader",
      });
      logAudioSwitchTotalDurationSummary(context, "lightweight");
      context.__fpAudioSwitchT0 = undefined;
      queueMicrotask(() => {
        audioSwitchResumeIfWasPlaying(context, vid);
        context.__fpAudioSwitchUserHadPaused = undefined;
      });
      return;
    }
    runNudgeWave("switched");
    queueMicrotask(() => {
      context.__fpAudioSwitchOutcomePath = "heavy";
      directResumePlaybackAfterAudioTrackChange(context, true);
      scheduleEndAudioTrackSwitchLoader(context, switchUiSession);
      audioSwitchResumeIfWasPlaying(context, vid);
      context.__fpAudioSwitchUserHadPaused = undefined;
    });
  };

  hlsInstance.on(HlsApi().Events.AUDIO_TRACK_SWITCHING, onSwitching);
  hlsInstance.on(HlsApi().Events.AUDIO_TRACK_SWITCHED, onSwitched);
  context.__fpAudioTrackSwitchNudgeCleanup = cleanupRef;

  fpAudioDebugLog(context, "listening for AUDIO_TRACK_SWITCHING / SWITCHED", {
    expected: expectedAudioTrackId,
    previous: previousAudioTrackId,
    altToMain,
    lightweightAudioSwitch,
    muted: vid.muted,
    paused: vid.paused,
  });

  if (altToMain) {
    hlsInstance.on(HlsApi().Events.BUFFER_FLUSHED, onAltToMainBufferFlushed);
  }

  if (!lightweightAudioSwitch) {
    // Mid fallback: nudge but keep listening — SWITCHED can arrive >1s after alt→main.
    fallbackMidTimer = setTimeout(() => {
      runAfterNextPaint(() => {
        if (settled) return;
        if (hlsInstance.audioTrack == expectedAudioTrackId) {
          fpAudioDebugLog(
            context,
            "nudge mid-fallback @650ms (still listening for SWITCHED)"
          );
          runNudgeWave("fallback-mid");
        }
      });
    }, 650);
  }

  fallbackFinalTimer = setTimeout(
    () => {
      runAfterNextPaint(() => {
        if (settled) return;
        const ok = hlsInstance.audioTrack == expectedAudioTrackId;
        fpAudioDebugLog(
          context,
          lightweightAudioSwitch
            ? "lightweight audio switch final cleanup @3s"
            : "nudge final-fallback @4s (stop listening)",
          { ok }
        );
        cleanup();
        rebuildAudioMenuUI(context);
        if (context.__fpAudioSwitchHoldActive) {
          context.__fpAudioSwitchHoldActive = false;
          const holdT = context.__fpAudioSwitchHoldTime;
          if (typeof holdT === "number" && Number.isFinite(holdT)) {
            try {
              vid.currentTime = holdT;
            } catch {
              /* ignore */
            }
          }
          fpAudioDebugLog(context, "hold: resume (final fallback)");
        }
        if (lightweightAudioSwitch) {
          logAudioSwitchLoaderDisplayTime(
            context,
            null,
            0,
            "lightweight-fallback-timer-no-loader"
          );
          logAudioSwitchElapsedSec(
            context,
            "fallback-3s (!SWITCHED) lightweight",
            { ok }
          );
          logAudioSwitchTotalDurationSummary(context, "lightweight-fallback");
          context.__fpAudioSwitchT0 = undefined;
          audioSwitchResumeIfWasPlaying(context, vid);
          context.__fpAudioSwitchUserHadPaused = undefined;
          return;
        }
        logAudioSwitchElapsedSec(
          context,
          "fallback-4s (!SWITCHED yet) heavy path → schedule loader hide",
          { ok }
        );
        if (ok) {
          runNudgeWave("fallback-final");
        }
        directResumePlaybackAfterAudioTrackChange(context, true);
        context.__fpAudioSwitchOutcomePath = "heavy-fallback";
        scheduleEndAudioTrackSwitchLoader(context, switchUiSession);
        audioSwitchResumeIfWasPlaying(context, vid);
        context.__fpAudioSwitchUserHadPaused = undefined;
      });
    },
    lightweightAudioSwitch ? 3000 : 4000
  );
}

function emitAudioChange(context: any) {
  try {
    const tracks =
      typeof context.getAudioTracks === "function"
        ? context.getAudioTracks()
        : [];
    const currentId =
      context.currentAudioTrackId === undefined
        ? null
        : context.currentAudioTrackId;
    const currentTrack = Array.isArray(tracks)
      ? (tracks.find((t: any) => t?.isCurrent) ?? null)
      : null;

    context.dispatchEvent(
      new CustomEvent("fastpixaudiochange", {
        detail: { tracks, currentId, currentTrack },
      })
    );
  } catch {}
}

function createAudioButton(
  context: any,
  name: string,
  index: number,
  isActive: boolean
) {
  const button = documentObject.createElement("button");
  button.className = "audioSelectorButtons";
  const displayName =
    (name ?? "").toString().toLowerCase() === "default"
      ? "Default"
      : (name ?? "").toString();
  button.textContent = displayName;
  button.title = displayName;

  if (isActive) {
    button.classList.add("active");
  }

  button.addEventListener("click", (event) => {
    const resolvedIndex = index;
    fpAudioDebugLog(context, "audio UI: switch request", {
      to: resolvedIndex,
      from: context.hls?.audioTrack,
      muted: context.video?.muted,
      paused: context.video?.paused,
    });
    const previousAudioTrackId =
      typeof context.hls?.audioTrack === "number" ? context.hls.audioTrack : -1;
    nudgePlaybackAfterAudioTrackSwitch(
      context,
      context.hls,
      resolvedIndex,
      previousAudioTrackId
    );
    applyAudioTrackSwitch(context, resolvedIndex);
    if (
      !shouldUseLightweightAudioTrackSwitchPath(
        context.hls,
        previousAudioTrackId,
        resolvedIndex
      )
    ) {
      directResumePlaybackAfterAudioTrackChange(context, true);
    }
    setTimeout(() => {
      runAfterNextPaint(() => {
        try {
          if (context.hls?.audioTrack !== resolvedIndex) {
            fpAudioDebugLog(context, "audio UI: re-apply track index");
            applyAudioTrackSwitch(context, resolvedIndex);
          }
        } catch {
          /* ignore */
        }
      });
    }, 0);
    setActiveButton(button, context.audioMenu.children);
    toggleAudioMenu(context);
    // Emit so external UIs always receive the current track snapshot
    emitAudioChange(context);
    event.stopPropagation();
  });

  return button;
}

function setupSubtitleButton(context: any, subtitleTracks: any) {
  context.ccButton.style.display =
    subtitleTracks.length > 0
      ? context.ccButton.classList.add("ccButtonLength")
      : context.ccButton.classList.remove("ccButtonLength");
}

function setupResolutionMenuButton(context: any) {
  // Remove any previous click listeners to avoid duplicates
  const newButton = context.resolutionMenuButton;
  const oldButton = newButton.cloneNode(true);
  newButton.parentNode.replaceChild(oldButton, newButton);
  context.resolutionMenuButton = oldButton;

  context.resolutionMenuButton.addEventListener("click", () => {
    // True toggle: if resolution menu is open, close and return
    const isOpen =
      context.resolutionMenu && context.resolutionMenu.style.display !== "none";
    if (isOpen) {
      context.resolutionMenu.style.display = "none";
      return;
    }
    // Otherwise, close other menus then open resolution
    hideMenus(context);
    toggleResolutionMenu(context);
  });
}

function handleBufferFlushed(context: any) {
  // Only for resolution / quality changes. Audio (and other) track switches also flush
  // buffers; running seek+play here races with our audio-switch logic and logs AbortError.
  if (!context.resolutionSwitching) return;
  if (!context.initialPlayClick) return;
  if (context.isBufferFlushed) {
    context.resolutionSwitching = false;
    return;
  }
  // Optional: force seeking to prevent desync
  const currentTime = context.video.currentTime;
  context.video.currentTime = currentTime + 0.001; // Small offset for accuracy

  if (context.wasPausedBeforeSwitch) {
    hideLoader(context);
    context.resolutionSwitching = false;
  } else {
    context.video
      .play()
      .then(() => {
        context.isBufferFlushed = true;
        hideLoader(context);
        context.resolutionSwitching = false;
      })
      .catch((error: any) => {
        const name = error?.name ?? "";
        if (name !== "AbortError") {
          console.error("Playback error:", error);
        }
        hideLoader(context);
        context.isBufferFlushed = true;
        context.resolutionSwitching = false;
      });
  }
}

function setActiveButton(activeButton: any, buttons: any) {
  Array.from(buttons).forEach((button: any) =>
    button.classList.remove("active")
  );
  activeButton.classList.add("active");
}

/** Creates `context.hls`, wires core listeners; safe to call multiple times. */
export async function ensureHlsRuntime(context: any): Promise<void> {
  await loadHlsFromCdn();
  if (context.hls) return;
  const H = getHlsConstructor();
  context.config = {
    ...context.config,
    ...streamTypeHlsOverrides(context.streamType),
  };
  context.hls = new H(context.config);
  hlsListeners(context);
  handleHlsQualityAndTrackSetup(context);
}

export {
  hlsInstance,
  initializeHLS,
  hlsListeners,
  handleHlsQualityAndTrackSetup,
  configHls,
  getFormattedAudioTracks,
  getFormattedSubtitleTracks,
  nudgePlaybackAfterAudioTrackSwitch,
  nudgeVideoElementOnly,
  directResumePlaybackAfterAudioTrackChange,
  shouldUseLightweightAudioTrackSwitchPath,
  applyAudioTrackSwitch,
  teardownHlsWindowNetworkListeners,
  rebuildAudioMenuUI,
  getHlsConstructor,
  loadHlsFromCdn,
};

export type { TrackInfo };

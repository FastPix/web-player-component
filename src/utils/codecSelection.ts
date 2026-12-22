/**
 * Video codec selection for multi-codec HLS.
 *
 * FastPix "plus" media list every rendition twice, once in H.264 and once in
 * H.265, at the same size and bandwidth. Left alone, hls.js loads both sets as
 * levels: the quality menu shows each rendition twice and ABR may wander
 * between codecs. Instead the master playlist is rewritten before hls.js
 * parses it, keeping only the variants of the best codec this device can
 * decode (H.265 when supported: the same picture at a lower bitrate, else
 * H.264). hls.js then sees a single-codec stream, so `hls.levels`, the menu and
 * every index-based quality switch agree with each other.
 *
 * A manifest with one codec, a variant without CODECS, or no codec this device
 * supports is passed through untouched, and hls.js handles it as before.
 *
 * The integrator can steer the choice with the `preferred-codec` attribute:
 * "h265" / "hevc", "h264" / "avc", or "auto" (default). A preference the
 * device can't decode falls back to auto.
 *
 * DRM: decoding a codec in the clear doesn't mean the browser's DRM can play
 * it encrypted (desktop Chrome decodes H.265, but its Widevine CDM rejects
 * encrypted H.265). So when the element has a `drmToken`, each codec is also
 * checked with `requestMediaKeySystemAccess` against the key systems hls.js
 * is configured with, and only codecs the CDM accepts are kept. That check is
 * asynchronous: `installCodecFilter` starts it before the manifest request so
 * the two overlap, and results are cached for the session. If H.265 was kept
 * and DRM still fails, the stream is reloaded once in H.264.
 */

/** "avc1" (H.264) or "hvc1" (H.265). */
export type VideoCodecFamily = "avc1" | "hvc1";

export interface VideoCodecChoice {
  /** The codec kept, or null when the manifest was left untouched. */
  family: VideoCodecFamily | null;
  /** Codecs the manifest offers, best first. */
  available: VideoCodecFamily[];
  /** Of those, the ones this device can play (decode, and decrypt for DRM). */
  supported: VideoCodecFamily[];
  /** DRM streams only: the decodable codecs the browser's DRM accepts. */
  drmSupported?: VideoCodecFamily[];
  reason:
    | "single-codec"
    | "missing-codecs"
    | "none-supported"
    | "preferred"
    | "preferred-unsupported"
    | "best-supported"
    /** A better or preferred codec decodes here, but not under DRM. */
    | "drm-unsupported";
}

export type CodecSupportCheck = (codec: string) => boolean;

// Best first: H.265 needs roughly half the bitrate of H.264 for the same picture.
const RANK: VideoCodecFamily[] = ["hvc1", "avc1"];

const FAMILY_BY_FOURCC: Record<string, VideoCodecFamily> = {
  avc1: "avc1",
  avc3: "avc1",
  hvc1: "hvc1",
  hev1: "hvc1",
};

const PREFERENCE: Record<string, VideoCodecFamily> = {
  h264: "avc1",
  avc: "avc1",
  avc1: "avc1",
  h265: "hvc1",
  hevc: "hvc1",
  hvc1: "hvc1",
};

const STREAM_INF = "#EXT-X-STREAM-INF:";
const IFRAME_STREAM_INF = "#EXT-X-I-FRAME-STREAM-INF:";

/** The video codec in a CODECS attribute value ("avc1.64001f,mp4a.40.2" → "avc1.64001f"). */
function videoCodecOf(codecs: string): string {
  return (
    codecs
      .split(",")
      .map((c) => c.trim())
      .find((c) => FAMILY_BY_FOURCC[c.slice(0, 4).toLowerCase()]) ?? ""
  );
}

/** "avc1"/"avc3" → "avc1", "hvc1"/"hev1" → "hvc1", anything else → null. */
export function videoCodecFamily(codec: string): VideoCodecFamily | null {
  return FAMILY_BY_FOURCC[String(codec).slice(0, 4).toLowerCase()] ?? null;
}

function codecsAttribute(tagLine: string): string | null {
  const match = /(?:^|[:,])CODECS="([^"]*)"/.exec(tagLine);
  return match ? match[1] : null;
}

/** Family of a variant tag line; null when it has no (known) video codec. */
function variantFamily(tagLine: string): VideoCodecFamily | null {
  const codecs = codecsAttribute(tagLine);
  return codecs == null ? null : videoCodecFamily(videoCodecOf(codecs));
}

/** Whether Media Source Extensions (managed or classic) can decode this video codec. */
export function isVideoCodecSupported(codec: string): boolean {
  const type = `video/mp4; codecs="${codec}"`;
  const scope = globalThis as any;
  for (const MS of [scope.ManagedMediaSource, scope.MediaSource]) {
    try {
      if (MS?.isTypeSupported?.(type)) return true;
    } catch {
      /* not supported */
    }
  }
  return false;
}

/** Maps a `preferred-codec` attribute value to a codec family; null for auto. */
export function parseCodecPreference(
  value: string | null | undefined
): VideoCodecFamily | null {
  return (
    PREFERENCE[
      String(value ?? "")
        .trim()
        .toLowerCase()
    ] ?? null
  );
}

/**
 * Decides which codec to keep from a master playlist. Pure apart from the
 * support check, which tests can replace.
 */
export function chooseVideoCodec(
  manifest: string,
  preference: string | null | undefined = null,
  isSupported: CodecSupportCheck = isVideoCodecSupported,
  isDrmSupported: CodecSupportCheck | null = null
): VideoCodecChoice {
  const codecsByFamily = new Map<VideoCodecFamily, string[]>();
  let missing = false;
  for (const line of manifest.split(/\r?\n/)) {
    if (!line.startsWith(STREAM_INF)) continue;
    const codecs = codecsAttribute(line);
    const codec = codecs == null ? "" : videoCodecOf(codecs);
    const family = videoCodecFamily(codec);
    if (!family) {
      missing = true;
      continue;
    }
    const list = codecsByFamily.get(family) ?? [];
    if (!list.includes(codec)) list.push(codec);
    codecsByFamily.set(family, list);
  }

  const available = RANK.filter((f) => codecsByFamily.has(f));
  // A family counts as supported when any of its variants can be decoded;
  // hls.js still drops the individual variants that can't.
  const decodable = available.filter((f) =>
    codecsByFamily.get(f)!.some((codec) => isSupported(codec))
  );
  const drmSupported = isDrmSupported
    ? decodable.filter((f) =>
        codecsByFamily
          .get(f)!
          .some((codec) => isSupported(codec) && isDrmSupported(codec))
      )
    : null;
  const supported = drmSupported ?? decodable;
  const choice = (
    family: VideoCodecFamily | null,
    reason: VideoCodecChoice["reason"]
  ): VideoCodecChoice => ({
    family,
    available,
    supported,
    ...(drmSupported ? { drmSupported } : {}),
    reason,
  });

  if (missing) return choice(null, "missing-codecs");
  if (available.length < 2) return choice(null, "single-codec");
  if (!supported.length) return choice(null, "none-supported");

  const preferred = parseCodecPreference(preference);
  if (preferred && supported.includes(preferred))
    return choice(preferred, "preferred");
  return choice(supported[0], fallbackReason(preferred, decodable, supported));
}

/** Why the best supported codec was kept instead of the preferred (or best decodable) one. */
function fallbackReason(
  preferred: VideoCodecFamily | null,
  decodable: VideoCodecFamily[],
  supported: VideoCodecFamily[]
): VideoCodecChoice["reason"] {
  if (preferred)
    return decodable.includes(preferred)
      ? "drm-unsupported"
      : "preferred-unsupported";
  return decodable[0] === supported[0] ? "best-supported" : "drm-unsupported";
}

/**
 * Removes the variants (and I-frame playlists) of every other video codec.
 * Renditions (#EXT-X-MEDIA), session data and all other tags are kept.
 */
export function filterManifestToCodec(
  manifest: string,
  family: VideoCodecFamily
): string {
  const lines = manifest.split(/\r?\n/);
  const out: string[] = [];
  let dropUri = false;
  for (const line of lines) {
    if (dropUri) {
      // The variant's URI is the next line that isn't a tag or blank.
      if (line.trim() && !line.startsWith("#")) {
        dropUri = false;
        continue;
      }
      if (!line.trim()) continue;
    }
    if (line.startsWith(STREAM_INF)) {
      const f = variantFamily(line);
      if (f && f !== family) {
        dropUri = true;
        continue;
      }
    } else if (line.startsWith(IFRAME_STREAM_INF)) {
      const f = variantFamily(line);
      if (f && f !== family) continue;
    }
    out.push(line);
  }
  return out.join("\n");
}

/** chooseVideoCodec + filterManifestToCodec. */
export function selectVideoCodec(
  manifest: string,
  preference?: string | null,
  isSupported?: CodecSupportCheck,
  isDrmSupported?: CodecSupportCheck | null
): { manifest: string; choice: VideoCodecChoice } {
  const choice = chooseVideoCodec(
    manifest,
    preference,
    isSupported,
    isDrmSupported
  );
  return {
    manifest: choice.family
      ? filterManifestToCodec(manifest, choice.family)
      : manifest,
    choice,
  };
}

// ─── DRM support ─────────────────────────────────────────────────────────────

// Strongest first, as the players' Widevine access request tries them: a codec
// counts as supported when the CDM accepts it at any of these levels.
const WIDEVINE_ROBUSTNESS = [
  "HW_SECURE_ALL",
  "HW_SECURE_DECODE",
  "HW_SECURE_CRYPTO",
  "SW_SECURE_DECODE",
  "SW_SECURE_CRYPTO",
];
const DEFAULT_KEY_SYSTEMS = ["com.widevine.alpha", "com.apple.fps"];
// Typical FastPix H.264 and H.265 (Main and Main 10) codec strings, probed
// before the manifest arrives so the CDM is already running when it does.
const WARMUP_CODECS = [
  "avc1.640028",
  "avc1.4d401f",
  "hvc1.1.6.L120.90",
  "hvc1.2.4.L120.90",
];
// Longer than a CDM ever takes to answer; past it the stream plays H.264.
const DRM_PROBE_TIMEOUT_MS = 2000;

/** Per key-system list and codec: true/false, or null when the probe failed. */
const drmProbeCache = new Map<string, Promise<boolean | null>>();

/** The key systems the element's hls.js instance tries, in its order. */
function keySystemsOf(context: any): string[] {
  const systems = context.hls?.config?.drmSystems ?? context.config?.drmSystems;
  const keys = systems ? Object.keys(systems) : [];
  return keys.length ? keys : DEFAULT_KEY_SYSTEMS;
}

/**
 * Asks each key system in turn whether it plays these codecs encrypted, in
 * one request per key system: the CDM keeps the capabilities it supports. The
 * first key system that accepts any of them answers for all of them, as it is
 * the one hls.js will end up using. Null when none accepts any (or there is
 * no EME): the caller then keeps H.264, which every CDM plays.
 */
async function probeKeySystems(
  keySystems: string[],
  codecs: string[]
): Promise<Set<string> | null> {
  const nav = (globalThis as any).navigator;
  if (typeof nav?.requestMediaKeySystemAccess !== "function") return null;
  for (const keySystem of keySystems) {
    const robustness =
      keySystem === "com.widevine.alpha" ? WIDEVINE_ROBUSTNESS : [""];
    const typeOf = (codec: string) => `video/mp4; codecs="${codec}"`;
    try {
      const access: MediaKeySystemAccess =
        await nav.requestMediaKeySystemAccess(keySystem, [
          {
            initDataTypes: ["cenc", "sinf", "skd"],
            videoCapabilities: codecs.flatMap((codec) =>
              robustness.map((r) => ({
                contentType: typeOf(codec),
                robustness: r,
              }))
            ),
          },
        ]);
      const kept = new Set(
        (access.getConfiguration().videoCapabilities ?? []).map(
          (c) => c.contentType
        )
      );
      return new Set(codecs.filter((codec) => kept.has(typeOf(codec))));
    } catch {
      /* this key system plays none of them: try the next */
    }
  }
  return null; // no key system answered: unknown, not "none"
}

/**
 * Whether the browser's DRM plays each codec encrypted: true/false per codec,
 * or null when that couldn't be determined (no answer within the timeout).
 * Cached for the session; only codecs not seen before are probed.
 */
export function drmCodecSupport(
  keySystems: string[],
  codecs: string[]
): Promise<Map<string, boolean | null>> {
  const prefix = `${keySystems.join(",")}|`;
  const missing = codecs.filter((codec) => !drmProbeCache.has(prefix + codec));
  if (missing.length) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const probe = Promise.race([
      probeKeySystems(keySystems, missing),
      new Promise<null>((resolve) => {
        timer = setTimeout(resolve, DRM_PROBE_TIMEOUT_MS, null);
      }),
    ])
      .catch(() => null)
      .finally(() => clearTimeout(timer));
    for (const codec of missing) {
      const key = prefix + codec;
      const answer = probe.then((kept) => (kept ? kept.has(codec) : null));
      drmProbeCache.set(key, answer);
      // Don't keep an unknown answer: the next stream asks again.
      answer.then((v) => v === null && drmProbeCache.delete(key));
    }
  }
  return Promise.all(
    codecs.map((codec) => drmProbeCache.get(prefix + codec)!)
  ).then((answers) => new Map(codecs.map((codec, i) => [codec, answers[i]])));
}

/** The distinct video codecs of a master playlist's variants. */
function manifestVideoCodecs(manifest: string): string[] {
  const codecs = new Set<string>();
  for (const line of manifest.split(/\r?\n/)) {
    if (!line.startsWith(STREAM_INF)) continue;
    const attr = codecsAttribute(line);
    const codec = attr == null ? "" : videoCodecOf(attr);
    if (codec) codecs.add(codec);
  }
  return [...codecs];
}

function isThenable<T>(value: unknown): value is PromiseLike<T> {
  return typeof (value as any)?.then === "function";
}

/**
 * selectVideoCodec for a player element: reads its `preferred-codec`, and for
 * a DRM stream (`drmToken` set) with more than one codec, also requires DRM
 * support, which makes the result a promise. An undetermined DRM answer counts
 * as H.264 only, since every CDM plays it. After a DRM failure in H.265
 * (installDrmCodecFallback) only H.264 is kept.
 */
export function selectVideoCodecFor(
  context: any,
  manifest: string
):
  | { manifest: string; choice: VideoCodecChoice }
  | Promise<{ manifest: string; choice: VideoCodecChoice }> {
  const preference = context.getAttribute?.("preferred-codec");
  const codecs = manifestVideoCodecs(manifest);
  const families = new Set(codecs.map(videoCodecFamily));
  if (!context.drmToken || families.size < 2)
    return selectVideoCodec(manifest, preference);
  if (context.__fpDrmCodecFallback)
    return selectVideoCodec(
      manifest,
      preference,
      undefined,
      (codec) => videoCodecFamily(codec) === "avc1"
    );
  return drmCodecSupport(keySystemsOf(context), codecs).then((support) =>
    selectVideoCodec(
      manifest,
      preference,
      undefined,
      (codec) => support.get(codec) ?? videoCodecFamily(codec) === "avc1"
    )
  );
}

// Fatal hls.js errors that a codec the CDM can't handle produces: no access to
// a key system for the stream's codecs, or encrypted media the browser rejects.
const DRM_CODEC_ERROR = /^(keySystem|bufferAppendError$|bufferAddCodecError$)/;

/**
 * If a DRM stream that was given H.265 fails with a key-system or media
 * error, reloads it once with H.264 only (from the same position). The error
 * is marked `fpCodecFallback` so the player's own error handler ignores it.
 * Registered once per hls.js instance; reset per stream by installCodecFilter.
 */
export function installDrmCodecFallback(context: any): void {
  const hls = context.hls;
  if (!hls || hls.__fpDrmCodecFallback) return;
  hls.__fpDrmCodecFallback = true;
  const Events = hls.constructor?.Events ?? {};
  hls.on(Events.ERROR ?? "hlsError", (_event: unknown, data: any) => {
    if (!data?.fatal || !DRM_CODEC_ERROR.test(String(data.details))) return;
    if (!context.drmToken || context.__fpDrmCodecFallback) return;
    if (context.videoCodecChoice?.family !== "hvc1" || !hls.url) return;
    context.__fpDrmCodecFallback = true;
    data.fpCodecFallback = true;
    if (context.debugAttribute || context.hasAttribute?.("debug"))
      console.log("[fastpix] DRM failed in H.265, reloading in H.264", data);
    const at = context.video?.currentTime || 0;
    if (at > 0)
      hls.once(Events.MANIFEST_PARSED ?? "hlsManifestParsed", () =>
        hls.startLoad(at)
      );
    hls.loadSource(hls.url);
  });
}

/** A master playlist the player downloaded before hls.js asked for it. */
export interface PreloadedManifest {
  url: string;
  responseUrl: string;
  text: string;
  // performance.now() times of the request that downloaded it.
  requestStart: number;
  responseStart: number;
  responseEnd: number;
}

// A preloaded playlist is only reused right after it was downloaded: later
// loads (lazy loading, live reloads, retries) must get a current copy.
const PRELOADED_MANIFEST_MAX_AGE_MS = 5000;

function sameUrl(a: string, b: string): boolean {
  if (a === b) return true;
  try {
    return new URL(a, location.href).href === new URL(b, location.href).href;
  } catch {
    return false;
  }
}

/**
 * The playlist that fetchStream (utils/index.ts) downloaded while checking
 * the stream URL, if it is for `url` and still fresh. Returned once only, so
 * every later load of the same URL goes to the network.
 */
function takePreloadedManifest(
  context: any,
  url: string
): PreloadedManifest | null {
  const pre: PreloadedManifest | undefined = context.__fpManifestPreload;
  if (!pre) return null;
  const fresh =
    performance.now() - pre.responseEnd <= PRELOADED_MANIFEST_MAX_AGE_MS;
  if (!fresh) {
    context.__fpManifestPreload = null;
    return null;
  }
  if (!sameUrl(pre.url, url)) return null;
  context.__fpManifestPreload = null;
  return pre;
}

/**
 * An hls.js playlist loader (pLoader) that runs master playlists through
 * `filter` before hls.js parses them. It wraps `Inner` (or, when that is
 * null, hls.js's `config.loader` at load time), so retries, timeouts, request
 * interception and preloaded responses all behave exactly as before. Level
 * and track playlists pass through unchanged.
 *
 * `preloaded(url)` may return a master playlist that was already downloaded
 * for that URL; it is then delivered without a network request.
 */
export function createCodecFilterLoader(
  Inner: any,
  filter: (manifest: string) => string | PromiseLike<string>,
  preloaded?: (url: string) => PreloadedManifest | null
): any {
  return class CodecFilterLoader {
    static readonly fpCodecFilter = true;
    static readonly fpInner = Inner;
    private readonly inner: any;
    // Set by abort/destroy so a filter still waiting (DRM probe) doesn't deliver.
    private cancelled = false;

    constructor(config: any) {
      const Base = Inner ?? config.loader;
      this.inner = new Base(config);
    }

    get stats() {
      return this.inner.stats;
    }
    set stats(value: any) {
      this.inner.stats = value;
    }
    get context() {
      return this.inner.context;
    }
    set context(value: any) {
      this.inner.context = value;
    }

    load(context: any, config: any, callbacks: any): void {
      if (context?.type !== "manifest") {
        this.inner.load(context, config, callbacks);
        return;
      }
      this.cancelled = false;
      const onSuccess = (response: any, stats: any, ctx: any, net: any) => {
        const data = response?.data;
        // A new response object: a preloaded response may be replayed.
        const deliver = (next: any) =>
          callbacks.onSuccess(
            next === data ? response : { ...response, data: next },
            stats,
            ctx,
            net
          );
        if (typeof data !== "string") return deliver(data);
        let next: string | PromiseLike<string>;
        try {
          next = filter(data);
        } catch {
          next = data; // never fail playback over codec selection
        }
        if (!isThenable<string>(next)) return deliver(next);
        next.then(
          (out) => !this.cancelled && deliver(out),
          () => !this.cancelled && deliver(data)
        );
      };

      let pre: PreloadedManifest | null = null;
      try {
        pre = preloaded?.(context.url) ?? null;
      } catch {
        pre = null;
      }
      if (pre) {
        // Already downloaded by the player's own check of the stream URL:
        // hand it to hls.js instead of requesting it again. Asynchronous, as
        // a network response would be.
        const manifest = pre;
        this.inner.context = context;
        const stats = this.inner.stats;
        if (stats?.loading) {
          stats.loading.start = manifest.requestStart;
          stats.loading.first = manifest.responseStart;
          stats.loading.end = manifest.responseEnd;
          stats.loaded = stats.total = manifest.text.length;
        }
        Promise.resolve().then(() => {
          if (this.cancelled) return;
          onSuccess(
            { url: manifest.responseUrl, data: manifest.text, code: 200 },
            stats,
            context,
            null
          );
        });
        return;
      }
      this.inner.load(context, config, { ...callbacks, onSuccess });
    }

    abort(): void {
      this.cancelled = true;
      this.inner.abort?.();
    }
    destroy(): void {
      this.cancelled = true;
      this.inner.destroy?.();
    }
    getCacheAge(): number | null {
      return this.inner.getCacheAge?.() ?? null;
    }
    getResponseHeader(name: string): string | null {
      return this.inner.getResponseHeader?.(name) ?? null;
    }
  };
}

/**
 * The codec-filtering pLoader for a player element, wrapping `inner`. The
 * element's `preferred-codec` attribute is read on every manifest, and the
 * decision is kept on `context.videoCodecChoice`. One class per inner loader,
 * so calling this repeatedly doesn't stack wrappers.
 */
export function codecFilterPLoader(context: any, inner: any): any {
  if (inner?.fpCodecFilter) inner = inner.fpInner;
  const cache: Map<any, any> = (context.__fpCodecLoaders ??= new Map());
  let Loader = cache.get(inner ?? null);
  if (!Loader) {
    Loader = createCodecFilterLoader(
      inner ?? null,
      (manifest) => {
        const keep = (r: { manifest: string; choice: VideoCodecChoice }) => {
          context.videoCodecChoice = r.choice;
          if (context.debugAttribute || context.hasAttribute?.("debug"))
            console.log("[fastpix] video codec", r.choice);
          return r.manifest;
        };
        const result = selectVideoCodecFor(context, manifest);
        return isThenable(result) ? result.then(keep) : keep(result);
      },
      (url) => takePreloadedManifest(context, url)
    );
    cache.set(inner ?? null, Loader);
  }
  return Loader;
}

/**
 * Puts the codec filter in front of the hls.js instance's current pLoader,
 * and for a DRM stream starts the DRM probe and arms the H.264 fallback.
 * Called before every loadSource.
 */
export function installCodecFilter(context: any): void {
  const config = context.hls?.config;
  if (!config) return;
  context.__fpDrmCodecFallback = false;
  // Start the DRM probe now, so it runs while the manifest downloads.
  if (context.drmToken)
    drmCodecSupport(keySystemsOf(context), WARMUP_CODECS).catch(() => {});
  installDrmCodecFallback(context);
  if (config.pLoader?.fpCodecFilter) return;
  config.pLoader = codecFilterPLoader(context, config.pLoader);
}

# Changelog

All notable changes to this project will be documented in this file.

## [1.0.33]

### Seek bar and picture-in-picture fixes

**Fixed**

- **Grey sliver at the end of the seek bar** – when a video finished or was fully buffered, the last few pixels of the seek bar stayed in the unfilled colour, and a small filled stub showed at the very start. The bar is now empty at the start and completely filled at the end.
- **Unmuting from picture-in-picture** – muting from the picture-in-picture window worked, but unmuting from it left the video silent and both the window and the player showing muted. Unmuting there now restores the sound and updates the player's volume controls.

**Updated**

- **Analytics** – `@fastpix/video-data-core` updated from 1.0.9 to 1.1.2.

## [1.0.32]

### Choose PlayReady hardware DRM on Edge

**New**

- **`prefer-playready` attribute** – add it to `fastpix-player` to play DRM-protected videos with PlayReady instead of Widevine on devices that have PlayReady hardware DRM, such as Edge on Windows with supported graphics. Hardware DRM blocks screen recording, which Widevine in desktop browsers on Windows can't do. Devices without PlayReady hardware DRM, and browsers without PlayReady such as Chrome and Firefox, keep using Widevine.
- Without the attribute nothing changes: Widevine is used first, and PlayReady only on devices that don't have Widevine.

**Improved**

- **Faster start** – the player downloaded the video's main playlist twice before playback could begin. It now downloads it once, which removes one request from every start.

**Fixed**

- **Player changing size while loading** – the player showed as a short black strip before the video's details arrived, and could disappear for a second or two when the thumbnail arrived after the video, which looked like the player loading twice. This was most visible on DRM-protected videos, where the licence request and the signed thumbnail are slower. The player now keeps a 16:9 shape until the video's own size is known, and then keeps that size.
- **Black flash after the first frame** – on private and DRM-protected videos the thumbnail can arrive after the video's first frame is already showing. The player then switched to the thumbnail, which the browser had to download again, leaving the player black for a second or two. The player now keeps the first frame in that case.
- **Browser tab stuck on "loading"** – a slow thumbnail kept the browser's loading indicator (the X in place of the refresh button) going for several seconds after the player was ready. The thumbnail is now checked in the background and no longer delays the page.
- **Subtitle text shown as plain text** – markup in a subtitle cue, other than standard WebVTT styling such as bold and italics, is now displayed as text instead of being added to the page.
- **Shoppable video product details** – product names and image URLs are now escaped before they are displayed, and product and cart links open only `http` and `https` addresses.

## [1.0.31]

### PlayReady DRM support

**New**

- **PlayReady** – DRM-protected videos can now play with PlayReady, on devices that don't have Widevine, such as Xbox and some smart TVs. The player gets the PlayReady licence from FastPix with the same `drm-token`, so no new attributes are needed.
- Browsers that support both Widevine and PlayReady, such as Edge, keep using Widevine. Safari keeps using FairPlay.

## [1.0.30]

### More reliable seek bar previews

**Fixed**

- **Preview images missing in Safari** – the seek bar could show only the time instead of a preview image when the browser blocked the player's check on the image, even though the image itself was available. The player now tries the image before falling back to the time.
- **Previews disappearing after a seek** – clicking the seek bar could replace working preview images with just the time. Previews that have already loaded now stay, and are no longer requested again after each seek.

## [1.0.29]

### Hide the Chromecast button with CSS

**New**

- **`--cast-button` CSS variable** – set `--cast-button: none` on `fastpix-player` to hide the Chromecast button. Leave it unset to keep showing the button only when a Chromecast is available.

## [1.0.28]

### No loading spinner when seeking within buffered video

**Fixed**

- **Spinner on buffered seeks** – seeking to a part of the video that had already downloaded briefly showed the loading spinner. Buffered seeks now play straight away without it, on any network, including right before the end of the buffered part. Seeking to a part that hasn't downloaded yet shows it only if loading takes longer than 0.6 seconds, so it no longer flashes on fast connections.
- **Long freeze after a seek** – a seek that landed exactly on the start of a video segment could leave the video frozen behind the loading spinner for up to 10 seconds, even though it had already downloaded.
- **Buffered part of the progress bar** – after jumping around a video, the progress bar could show parts as buffered that hadn't downloaded. It now shows only what is buffered without a break from the current position, so the buffered area may look shorter than before.
- **Custom content removed when casting** – starting a Chromecast session deleted anything placed inside `<fastpix-player>`, such as custom buttons, overlays or a playlist panel. It now stays in place.
- **Progress bar while casting** – the coloured part of the progress bar stayed still during a Chromecast session. It now follows the TV.

## [1.0.27]

### Steadier live streams, more accurate loading spinner and glass theme for every menu

**New**

- **Glass theme for the speed and playlist menus** – with `menu-theme="glass"`, the playback speed menu and playlist panel now match the quality, audio and subtitle menus, each with a header and close button. The `classic` theme is unchanged.

**Improved**

- **Live streams recover on their own** – when a live stream that was playing hits a serious network or playback error, the player keeps the loading spinner up and retries up to five times (about 30 seconds or more) before showing an error. If the viewer loses their internet connection, the player shows an offline message, keeps trying, and resumes at the live point when the connection returns, without a page refresh. This also works when the browser wrongly reports that it is online, for example behind a VPN. Expired or invalid tokens, DRM errors and unsupported codecs still show an error straight away.
- **Lower memory use on long live streams** – the player keeps 30 seconds of already-played live video instead of 90. On-demand videos still keep 90 seconds.
- **More accurate loading spinner** – the spinner stays until the picture actually moves, so you no longer see a frozen frame without one after a seek. It also no longer flashes for very short pauses (under 0.4 seconds) during playback.

**Fixed**

- **Sound playing over a frozen picture** – when the video ran out of buffer on a slow connection, the sound could carry on over a frozen picture. Sound and picture now stop together and resume together.
- **Missing spinner while buffering** – the loading spinner could disappear as soon as buffering started, so the player looked stuck. It now stays until playback resumes.
- **Clearer message when a live stream is off air** – opening a live stream that isn't running now shows "Stream is inactive" instead of "Invalid Playback URL".
- **Clearer error messages** – viewers now see "Stream is inactive", "Invalid token" or "The video you are trying to access is not available" where these apply, instead of a general loading error.
- **Repeated requests on live streams** – a failed live request could set off a rapid loop of new ones, causing high CPU use and `net::ERR_INSUFFICIENT_RESOURCES` errors in Chrome.
- **Play clicks during loading** – pressing play before the stream had finished loading could leave the video paused behind a spinner.
- **Duplicate downloads** – the player could keep downloading video in the background that was never played, using extra data and memory.
- The loading spinner no longer shows behind error messages.
- The play/pause button no longer stays highlighted after the first play click.
- The shading behind the controls no longer has rounded bottom corners on a square player. It now follows `--player-border-radius`.
- Long playlist sessions no longer do extra work for each video that has been played.

## [1.0.26]

### Settings menus that fit any player size, glass menu theme and audio switching fix

**New**

- **`menu-theme` attribute** – set `menu-theme="glass"` for translucent quality, audio and subtitle menus with a header, a check mark on the selected item and a "Recommended" label on Auto. When a video has more than seven qualities, the extra ones fold under "More qualities". `classic` (the default) keeps the current look.
- **Glass theme styling** – new CSS variables `--menu-glass-background` and `--menu-glass-blur`. The theme also uses your `accent-color` and `primary-color`.
- **Quality badges** – the quality menu marks resolutions with HD, FHD, 2K and 4K badges, from highest to lowest. When two qualities share a resolution, they're labelled Standard and High instead of showing their bitrate (hover a row to see it).

**Improved**

- **Menus fit inside the player** – the quality, audio and subtitle menus no longer get cut off on small players (320×200 and mobile sizes) or at 1024 and 1440 layouts. They open scrolled to the selected item, and long track names end in "…" with the full name on hover.
- **Easier-to-read menus on small players** – larger text and more spacing in the classic theme, and resolutions line up in one column.
- **Clearer subtitles** – larger text on medium and small players, a darker background, and lines that use up to 80% of the player's width instead of 50%. On small players, subtitles fade while the controls are visible and move to the top when paused, so they don't cover the play button.
- **Container resizing** – the player now updates its layout when its container changes size, not only when the browser window does.

**Fixed**

- **Audio track switching** – choosing a language from the audio menu now works on videos with separate audio for each quality level. Previously the menu showed the new language, but the original audio kept playing. The chosen language now also stays selected when the quality changes.
- **Smoother audio switching, especially in Safari** – while a video plays, the current audio keeps playing until the new language is ready, instead of being cleared first. Safari could go silent or pause for seconds after a switch on slower connections; in testing with a slow network, the silent gap went from about 3 seconds to none.
- The centre play/pause button no longer appears on top of an open settings menu.

## [1.0.25]

### H.265 support, smoother seeking and refreshed controls

**New**

- **Automatic H.264 / H.265 selection** – for videos encoded in both, the player loads only the codec the viewer's device can play, preferring H.265 for the same picture quality with less data. The quality menu lists each resolution once. DRM-protected videos use a codec the browser's DRM supports.
- **`preferred-codec` attribute** – choose the codec yourself with `h264`, `h265` or `auto` (default). If the device can't play your choice, the player picks one that works.
- **`videoCodecChoice` property** – shows which codec the player chose and why.
- **Playlist descriptions** – add a `description` to a playlist item to show it in the playlist panel.
- **More styling options** – new CSS variables: `--seekbar-height`, `--seekbar-height-hover`, `--progress-bar-buffered` and `--fp-control-color`.

**Improved**

- **Smoother seeking** – after jumping to a part of the video that hasn't loaded, sound and picture now start together instead of the sound playing over a frozen picture.
- **Clearer loading** – on slow connections, the loading spinner stays visible until the video actually plays. It no longer flashes during quick quality changes.
- **Refreshed controls** – matching icons, and a slimmer seek bar that grows on hover and is easier to click.
- **Quality menu** – hidden when a video has only one quality. Qualities with the same resolution now show their bitrate.

**Fixed**

- Custom subtitles (`fastpixsubtitlecue`) no longer appear before the video is first played.
- On small players, the centre controls stay aligned when a playlist's previous or next button is hidden.

## [1.0.24]

### Stronger Widevine protection & option to disable hover previews

- **Stronger Widevine DRM** – the player now uses hardware-level protection when the device supports it, so screen recorders such as Loom capture a black video. Devices without it keep playing as before.
- **New `disable-thumbnail-hover-previews` attribute** – shows only the timestamp when hovering the seekbar, without loading preview images. Previews stay on by default.
- Removed debug console logs.

## [1.0.23]

### FairPlay playback fix for Safari

DRM playback failed on Safari with "A DRM (Digital Rights Management) error occurred. Please check your drm-token or token for the stream." The tokens were never the problem — no license or certificate request was sent at all. The same stream played correctly in Shaka and the hls.js demo.

- **FairPlay no longer receives Widevine robustness values** – `drmSystemOptions` set `videoRobustness`/`audioRobustness` to `SW_SECURE_CRYPTO`, a Widevine-only string. hls.js has no per-key-system override and applies these options to every key system, so Safari's CDM rejected the `com.apple.fps` configuration and `requestMediaKeySystemAccess` failed before any network request was made. Robustness is now left empty when the browser exposes FairPlay, while Widevine keeps `SW_SECURE_CRYPTO` on Chromium. This is a follow-up to the 1.0.21 entry below, which moved robustness to the key hls.js actually reads and so made the mismatch take effect for the first time.
- **The resulting error message was misleading** – the key-system failure surfaced as advice to check `drm-token`, pointing at credentials that had not yet been used.

## [1.0.22]

### Poster & hover preview fixes for private (token-signed) playback

Image endpoints were being requested without the token that manifest requests already carried, so on private media the poster never appeared and seekbar hover previews flashed in and out before settling on a bare timestamp. Public playback was unaffected, which is why this went unnoticed.

- **Poster now loads on private media** – `context.thumbnailToken` was read when building the poster URL but never assigned anywhere, so the request always went out unsigned and returned `401`. It is now populated from a new optional `thumbnail-token` attribute, falling back to the playback `token`. This also makes `thumbnail-time` take effect on private playback, where it previously appeared to do nothing.
- **Poster failures are no longer silent** – the poster was applied only from the image's `onload`, with no `onerror`, so a rejected request produced a player with no poster and no diagnostic. Failures now warn.
- **`thumbnail-time="0"` is honoured** – the attribute was parsed with `||`, so a legitimate `0` was treated as absent and fell through to `NaN`, sending `?time=NaN`.
- **Spritesheet image URL now carries the token** – `fetchThumbnailJson` requested the JSON with `?token=`, then rebuilt the `.jpg` URL from scratch with only `?interval=`. On private playback the sheet returned `401`, the `<img>` errored, and previews silently degraded to timestamp-only. The image now receives the same credentials as the JSON.
- **Hover listeners are attached once** – the spritesheet failure path called `attachProgressBarListeners` a second time without removing the first, so every pointer move ran two handlers over the same pill: one painting the frame, one rendering timestamp-only. This was the visible flicker. The handler now reads a mutable `context.thumbnailPreview`, so a sheet that fails or arrives late updates that single object instead of adding a second listener. `thumbnailSeeking()` re-runs on every `canplay` and no longer stacks listeners on repeat runs.
- **Frames are promised only once the sheet loads** – the pill was sized for frames up front, then collapsed to a timestamp when the image failed, producing a preview that appeared and vanished. It now starts as timestamp-only and upgrades when the image is confirmed loadable; sheets already proven to load are remembered so later runs do not flicker back.
- **`202 Accepted` is no longer fatal** – while an advanced spritesheet is still being generated server-side the image endpoint answers `202` with a JSON body, which an `<img>` reports as a load error and which permanently disabled frame previews. The sheet is now polled with backoff (1s → 15s) and the preview upgrades itself once the sheet lands.
- **The final tile is reachable** – `findCurrentTile` iterated to `tiles.length - 1`, so the last tile never matched and the tail of the seekbar kept showing whichever frame was drawn previously.
- **Preview no longer disappears at the ends of the seekbar** – a hovered time past `duration` (which happens on sub-pixel rounding, and while dragging the scrubber beyond either end) was treated as invalid and hid the pill mid-drag. The time is clamped to `[0, duration]` instead.
- **Preview follows the cursor while seeking** – the hovered time was overridden with `video.currentTime` whenever the player was seeking or under-buffered, so the frame jumped away from the pointer for a moment after every click on the seekbar. Frames come from the spritesheet, not the decoded video, so the hovered time is always used.
- **The pill is not rebuilt mid-hover** – `setupThumbnailElements` tore down the pill's children and re-appended its container on every run, including the `canplay` that follows a seek. It is now idempotent.

## [1.0.21]

### TypeScript declarations & SSR support

- **Bundled type declarations** – the package now ships `dist/player.d.ts`, giving consumers full autocomplete and type-checking for `FastPixPlayer` (now exported) and its public methods.
- **JSX support for `<fastpix-player>`** – the element is a recognized intrinsic element in `.tsx` on both React 18 and 19, with all player attributes enumerated and typed. Adding a new attribute requires a matching entry in `src/types/global.ts`.
- **SSR-safe import** – importing the SDK during server rendering (e.g. Next.js) no longer crashes. Data monitoring is now loaded lazily in the browser, only when tracking is enabled, which also keeps it out of the initial download.
- **DRM robustness fix** – robustness was configured under a key hls.js never reads, making it a silent no-op; it is now applied via `drmSystemOptions` as intended.
- **Stream error handling** – a missing HTTP status no longer bypasses the error handler; it falls back to the generic playback message.
- **Build** – migrated from esbuild CLI scripts to tsup with an explicit `tsc --noEmit` gate. Output filenames (`player.js`, `player.esm.js`) are unchanged.
- `hls.js` and `react` are declared as optional peer dependencies, reflecting that both appear only in type positions and neither is a runtime dependency.

## [1.0.20]

### Code sanitization & maintainability

Internal hardening and cleanup pass. No public API, attribute, or runtime behavior changes — existing integrations upgrade transparently.

- **Safer numeric parsing** – standardized on the `Number` namespace (`Number.parseFloat`, `Number.parseInt`, `Number.isNaN`, `Number.isFinite`, `Number.NaN`) across the player, avoiding the loosely-coerced global variants for more predictable parsing of attributes, volumes, playback rates, and chapter/overlay timings.
- **Defensive property access** – replaced manual existence checks with optional chaining and removed redundant guards in the HLS error handling, cast URL resolution, audio/subtitle track resolution, and quality-level code paths.
- **DOM hygiene** – switched node teardown to `childNode.remove()`, batched repeated `classList` add/remove calls, and moved to `dataset` for `data-*` attributes during responsive layout and slot setup.
- **Reduced complexity** – decomposed several large functions (playlist navigation, Chromecast session handling, HLS audio-track formatting, video-listener setup, thumbnail normalization) into focused helpers, improving readability without altering behavior.
- **De-duplication & dead-code removal** – consolidated repeated playlist-item overlay and audio-default-resolution logic into shared helpers, dropped unused imports/variables and an unreferenced module, and removed unnecessary type assertions.
- **Hardened regex usage** – trailing-slash normalization for spritesheet/poster hosts no longer relies on a backtracking-prone pattern.

## [1.0.19]

### Domain migration: `fastpix.io` → `fastpix.com`

All first-party endpoints baked into the player have moved from the `.io` TLD to `.com`. No attribute changes are required — existing integrations that rely on the built-in defaults will start hitting the new hosts on upgrade.

- **HLS playback host** – default stream base changed from `https://stream.fastpix.io` to `https://stream.fastpix.com` for both on-demand and live streams, and for episode switching in the playlist flow.
- **DRM endpoints** – Widevine license, FairPlay license, and FairPlay certificate URLs now resolve under `https://api.fastpix.com/v1/on-demand/drm/...` (previously `api.fastpix.io`).
- **Spritesheet / poster host** – `spritesheet-src` default updated from `images.fastpix.io` to `images.fastpix.com`. Consumers that explicitly set `spritesheet-src` are unaffected.
- **Shoppable cart fallback** – when `cart-goto-link` is not provided, the cart CTA now links to `https://www.fastpix.com` instead of `https://www.fastpix.io`.

> **Note:** the `.io` hosts continue to serve traffic for now and existing integrations will keep working, but they are slated for deprecation — please migrate to `.com`. The `images.fastpix.io` default referenced in the 1.0.18 entry below is now `images.fastpix.com`.

## [1.0.18]

### Spritesheet hover previews

- **`spritesheet-src`** – overrides the host that serves the hover-preview spritesheet and poster `thumbnail.jpg`. Defaults to `images.fastpix.io`. Accepts a bare host (e.g. `images.example.com`) or a full URL; trailing slashes are stripped and `https://` is added when no scheme is supplied. Previously a bare host was concatenated as a relative path against the page origin, producing 404s like `http://<your-site>/images.example.com/<id>/thumbnail.jpg`.
- **`enable-advanced-spritesheet`** – boolean. Switches hover previews from the default sheet to the higher-density advanced sheet (`advanced-spritesheet.json/.jpg`). More frame-accurate scrubbing at the cost of a larger image download.
- **`advanced-spritesheet-interval`** – integer `1`–`10`. Seconds between consecutive tiles on the advanced spritesheet (passed as `?interval=N` on the JSON and JPG requests). Out-of-range or non-numeric values are ignored and the API default of `10` is used. Has no effect unless `enable-advanced-spritesheet` is also present.

### Hover preview reliability

- **Instant interactivity** – the seekbar's hover/scrub listeners now attach as soon as the spritesheet JSON arrives, instead of waiting for the entire spritesheet image (which can be several megabytes for the advanced variant) to finish downloading. The timestamp pill follows the cursor immediately; the frame fills in as the image streams.
- **Tile dimensions derived from JSON** – `backgroundSize` is now computed from the sheet's declared dimensions rather than `image.naturalWidth`, so previews render correctly the first time, not only after the image fully decodes.
- **Two JSON schemas supported** – `fetchThumbnailJson` now normalizes both the legacy `tiles[]` response and the newer grid response (`columns`, `rows`, `interval`, `tileWidth`, `tileHeight`) into a single shape. The grid variant was previously rejected as malformed and fell back to timestamp-only previews.
- **Deterministic image URL** – the spritesheet image URL is reconstructed from the playback ID and variant rather than trusted from the JSON's `url` field, working around upstream responses that occasionally return a mis-cased filename (`advanced-Spritesheet.jpg`) that 404s on the CDN.
- **Cache key includes variant and interval** – switching between normal and advanced spritesheets, or between intervals, no longer serves a stale cached JSON.
- **Safer tile lookup** – `findCurrentTile` guards against missing or empty `tiles` so an unexpected response shape can no longer throw `Cannot read properties of undefined (reading 'length')` during hover.

## [1.0.17]

### Custom quality API

- **`getQualityLevels()`** – returns all available renditions (`id`, `label`, `height`, `width`, `bitrate`, `frameRate`).
- **`setQualityLevel(id)`** – locks playback to a specific rendition (manual mode).
- **`setQualityAuto()`** – re-enables ABR; clears any manual lock.
- **`getPlaybackQuality()`** – snapshot of current state: `{ mode, lockedLevel, loadedLevel }`.
- **`--resolution-selector: none`** – CSS variable to hide the built-in quality button when using a custom menu.

### Quality events

- **`fastpixqualitylevelsready`** – fires after manifest parse; `detail.levels` is the full rendition ladder. Build your quality menu here.
- **`fastpixqualitychange`** – fires on every ABR or manual switch; `detail` includes `mode`, `lockedLevel`, `loadedLevel`, and `previousLoadedLevel`.
- **`fastpixqualityfailed`** – fires on invalid `levelId` or rendition load error; `detail.reason` describes the failure.

### Named overlay slots

- Eight slot regions (`top-left`, `top-center`, `top-right`, `center-left`, `center-right`, `bottom-left`, `bottom-center`, `bottom-right`) let you place any HTML over the video as light-DOM children of `<fastpix-player>`.
- **`--user-slot-z`** – controls stacking order of the slot layer (default `6`).
- **`--user-slot-bottom-clearance`** – space between bottom-row slots and the seek bar (default `64px`).
- Shadow part **`part="user-slots"`** exposed for page-level `::part` styling.



## [1.0.16]

### Updated

- **Analytics / Video Data** – `@fastpix/video-data-core` dependency range updated to `^1.0.7`.

### Live playback

- **Cleaner live UI** – For `stream-type="live-stream"`, the duration-style time readout stays hidden so the experience matches open-ended live viewing.

### On-demand playback

- **Smarter background loading on VOD** – On-demand streams use settings tuned for typical recorded playback; live streams use a lighter profile suited to the live edge.

### Performance & stability

- **Smoother day-to-day use** – Less chance of the browser reporting long scripting tasks during normal actions (timeline updates, audio track changes, subtitle changes, and Chromecast handoff).
- **Programmatic audio** – When you switch tracks via `setAudioTrack(...)`, the built-in audio menu stays aligned with fewer redundant updates.

## [1.0.15]

### Audio & Subtitle UX (tracks + subtitles)

- **New attribute: `hide-native-subtitles`**  
  - When present, the internal subtitle container never paints text, so the built‑in overlay stays visually hidden even when a track is enabled.  
  - All subtitle APIs still work as usual: `fastpixsubtitlecue` continues to fire with `{ text, language, startTime, endTime }` and the native `TextTrack` state is unchanged.  
  - Recommended when you render subtitles in your own UI (React overlay, custom HTML) and want to guarantee there is no duplicate text from the built‑in overlay.

- **Clarified behavior: `disable-hidden-captions`**  
  - Now applied as an **initial state only**: on load, the player disables all subtitles/captions without emitting `fastpixsubtitlechange`.  
  - After load, users (or your code) can still turn subtitles on via the built‑in menu or `setSubtitleTrack(...)`; the internal overlay is allowed to show again unless `hide-native-subtitles` is also set.

### Programmatic seek

- **`seekForward(seconds)`** and **`seekBackward(seconds)`** – New methods on the `<fastpix-player>` element to jump the playhead forward or back by a given number of seconds (clamped to the media range). Use them for custom “+10s” / “−10s” buttons or app shortcuts; the built-in skip buttons still follow `forward-seek-offset` / `backward-seek-offset` when set. Documented in README (Programmatic playback control and section 1.3 custom-controls example).

## [1.0.14]

### Audio & Subtitle Tracks

- **Switch by name (label)** – `setAudioTrack(languageName)` / `setSubtitleTrack(languageName | null)` switch tracks by **label/name** (no numeric ids required).
- **Set defaults by name** – New attributes:
  - `default-audio-track="French"`
  - `default-subtitle-track="English"`
- **Cleaner track lists** – `getAudioTracks()` / `getSubtitleTracks()` now avoid duplicate entries when multiple tracks share the same label.
- **Better events for integrations**
  - `fastpixtracksready` includes the **full current track objects** (`currentAudioTrackLoaded`, `currentSubtitleLoaded`) in addition to the track lists.
  - `fastpixaudiochange` / `fastpixsubtitlechange` include the **current track object** (`currentTrack`) so you can log/update UI easily.

## [1.0.13]

### Readme.md

- Updated Readme.md file

## [1.0.12]

### Changed

- **Build & package** – ESM build is now a single bundled file (`dist/player.esm.js`), so `import '@fastpix/fp-player'` works in React, Vite, and other bundlers without "Could not resolve ./utils/..." errors. CDN build stays at `dist/player.js` for backward compatibility with existing script-tag and CDN URLs.
- **Exports** – `"import"` resolves to `player.esm.js`; `"require"` and `main` resolve to `player.js` (IIFE).
- **Build size** – Stripped legal comments and debugger statements in both builds for slightly smaller output.


## [1.0.11]

### Features you can use

- **Programmatic playback control** – JavaScript API: `play()`, `pause()`, `mute()`, and `unmute()` for controlling playback and volume from your code (e.g. custom controls, Shorts-style UI, or framework integrations). `mute()`/`unmute()` sync with Chromecast when casting.
- **Seekbar position** – Use CSS variable `--seekbar-bottom` (e.g. `0px`) to move the progress bar to the very bottom. Thumbnail preview stays above it.
- **Invisible bar, keep preview & seek** – Set `--progress-bar-invisible: 1` to hide the bar visually while keeping hover thumbnail/timestamp preview and click-to-seek. Use your own progress bar on top.
- **Style the bar** – Use `--progress-bar-track-unfilled`to style the track.
- **Thumbnail hover on seekbar** – Hover or drag on the seekbar to see a frame preview (spritesheet) or timestamp pill when no thumbnails are available.
- **Shorts mode** – Attribute `autoplay-shorts` for muted autoplay, loop, and feed-friendly behavior.
- **Free keyboard keys** – Attribute `disable-keyboard-controls` so your app can use Arrow Up/Down (e.g. next/prev) without the player capturing them.
- **Accent color** – Attribute `accent-color` or CSS `--accent-color` for theming; your app can read it to match a custom progress bar.

### Fixed

- **Chromecast** – Fixed casting with m4s segments for both private and public playback;DRM playback casting remains unresolved and is still being worked on.
- **DRM Playback** - DRM Playback issue in player is fixed..

---

## [1.0.10]
### Changed
- Updated npm authentication from Classic token to Granular token for improved security and fine-grained permissions.

## [1.0.9]
- Added `skip-intro-start` and `skip-intro-end` and `next-episode-button-overlay` buttons support.
- Fixed shoppable video hotspot issue
- Added `player-buttons` slot

## [1.0.8] 

### New & Improved: Playlist
- Added playlist APIs: `addPlaylist(playlist)`, `next()`, `previous()`, `selectEpisodeByPlaybackId(playbackId)`
- Supported attributes: `default-playback-id`, `hide-default-playlist-panel`, `loop-next`
- Events: `playbackidchange`, `playlisttoggle`
- Custom navigation hooks: `customNext(handler)`, `customPrev(handler)`; call `i.next()`/`i.previous()` inside your handlers
- Default playlist panel can be hidden to build a fully custom panel via `slot="playlist-panel"`
- Introduced `destroy()` for lightweight teardown before custom source-switching flows

### iOS Volume Behavior
- When iOS-specific volume button is active, standard slider/button are hidden

### Menu Bugs fixed
- Fixed playlist panel toggle inconsistencies (open/close state and pointer events)
- Ensured external custom panel shows/hides reliably with `playlisttoggle`
- Resolved menu overlap by closing rate/audio/subtitle/resolution menus when opening playlist panel

## [1.0.7] - 2025-09-04

- Fixed "OpenOnPlay" and "autoClose" issue for shoppable-video-player theme

## [1.0.6] - 2025-08-19

 - Removed unnecessary console logs

## [1.0.5] - 2025-08-18

### New Feature: Shoppable Video Support

- **Shoppable Video Player Theme**: Introduced `shoppable-video-player` theme with full-featured product sidebar, interactive hotspots, and comprehensive product catalog functionality
- **Shoppable Shorts Theme**: Added `shoppable-shorts` theme for simplified external link integration optimized for social media and mobile-first content
- **Product Integration**: Support for product data configuration with hover effects, click actions, and time-based product activation
- **Interactive Hotspots**: Clickable markers on video timeline that link to specific products
- **Post-Play Overlay**: Product carousel that appears when video ends to encourage continued engagement
- **Responsive Design**: Cart button and sidebar adapt to different screen sizes with theme-specific visibility rules
- **Developer Documentation**: Comprehensive developer guide with configuration examples, troubleshooting section, and best practices

## [1.0.4] - 2025-07-09

### DRM Support & Chapters updation

- DRM support included
- Chapters feature updated

## [1.0.3] - 2025-05-05

### Bug Fix

- Fixed the spritesheet issue.

## [1.0.2] - 2025-04-29

### Beta Feature: Chromecast Integration

- **Initial Chromecast Support (Beta)**: Added foundational support for Google Chromecast. This includes:
  - Chromecast session detection and management.
  - Remote playback toggling with fallback to local player.
  - Volume and mute sync between player and Chromecast.
  - Session cleanup on load and playback resume logic.

## [1.0.1]

### Enhancements & Bug Fixes:

- **PIP Control Removed in Firefox Mobile**: Fixed an issue where the Picture-in-Picture (PIP) control was displayed on Firefox mobile browsers when it shouldn't be.
- **Subtitle Menu UI Fixes**:
  - Fixed an issue where the subtitle menu was cropped, and scrolling was unavailable for videos with over 10 subtitles.
  - Ensured that if multiple subtitles exist, the list is scrollable and properly displayed in the UI.
- **Subtitle Overlay Fix**: Resolved an issue where, after turning off subtitles, the background overlay remained visible instead of disappearing.
- **Data Metrics Integration**: Added **Quality of Experience (QoE) scoring** in the FastPix dashboard, allowing users to monitor streaming quality.
- **Enable Cache Busting (Beta)**: Introduced an experimental **cache-busting** feature to ensure that when tracks are added dynamically, the player checks for an updated manifest.

## [1.0.0]

### Initial Release:

- **Playback**: Introduced basic video playback functionality.
- **Signed Playback**: Enabled secure signed playback options.
- **Stream Types**: Added support for various stream types.
- **Responsiveness**: Ensured responsive design for different devices.
- **Error Handling**: Implemented robust error handling mechanisms.
- **Customizability**: Provided extensive customization options for users.
- **Keyboard Accessibility Controls**: Added keyboard shortcuts for better accessibility.
- **Lazy Loading**: Implemented lazy loading for improved performance.
- **Chapters**: Enabled chapter functionality for video navigation.
- **Script Support for Video Events:**: Added support for listening to video events via scripts.
- **Poster customizations**: Allowed customization of video posters.
- **Thumbnail Customization**: Enabled custom thumbnails for videos.
- **Forward and Rewind Playback Customizations:**: Provided options for customizable forward and rewind playback.
- **Playback Rates**: Allowed adjustment of playback rates.
- **Styling Options**: Added various styling options for UI elements.
- **Volume Management**: Implemented advanced volume control features.
- **Subtitle Switching**: Enabled switching between available subtitles.
- **Audio Track Switching:**: Allowed switching between different audio tracks.
- **Thumbnail Hover Previews**: Introduced thumbnail previews on hover.
- **Customizing Time Display**: Allowed customization of time display formats.
- **Start Time**: Implemented functionality to set a specific start time for playback.
- **Placeholder**: Added placeholder support for loading states.
- **offline/online control**: Provided control mechanisms for offline/online scenarios.
- **Title Display**: Implemented title display options for videos.
- **Overriding Default Behaviors**: Allowed users to override default player behaviors.

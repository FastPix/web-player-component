export const skeleton: string = `

/* Register --progressBar-thumb-position as a typed property so CSS can
   interpolate it smoothly when the value changes (e.g. during seeks). */
@property --progressBar-thumb-position {
  syntax: '<percentage>';
  inherits: false;
  initial-value: 0%;
}

/* CSS Variables */
:host {
    --icon-width: 24px;
    --icon-height: 30px;
    --icon-big-width: 30px;
    --icon-big-height: 30px;
    --button-width: 32px;
    --button-height: 32px;
    --button-big-width: 64px;
    --button-big-height: 64px;
    --font-size: 16px;
    --border-radius: 3px;
    --media-object-fit: cover;
    --media-object-position: center;
    --accent-color: #5D09C7;
    --primary-color: #F5F5F5;
    --secondary-color: #000;
    --thumbnail-max-width: 150px;
    --cast-button-display: flex;
    --previous-episode-button: flex;
    --shoppable-sidebar-width: 30%;
    --shoppable-sidebar-background-color: rgba(255, 255, 255, 0.75);
    /* User slot overlay (see SLOTS_DEVELOPER_GUIDE.md) */
    --user-slot-z: 6;
    /* Avoid vh in default — mobile URL bar and early layout make vh-based padding jump. Override per app. */
    --user-slot-bottom-clearance: 64px;
    --play-button-initialized: flex;
    --mobile-play-button: flex;
    --mobile-play-button-initialized: flex;
    --player-border-radius: 0px;
    --progress-bar-track-unfilled: rgba(255, 255, 255, 0.14);
    --progress-bar-buffered: var(--primary-color); /* buffered span: #F5F5F5 by default */
    aspect-ratio: 16 / 9;
    display: block; /* Ensure the custom element is a block-level element */
    font-family: Arial, sans-serif;
    aspect-ratio: var(--aspect-ratio); /* Use the aspect ratio variable */
    /* Lets page CSS and integrators use @container queries against player width (not just the viewport). */
    container-type: inline-size;
    container-name: fp-player;
}

:host(:focus) {
    outline: none;
}
        
video {
    width: 100%;
    height: 100%;
    /* Keeps the player's shape when its height comes from the video (no height
       or --aspect-ratio set on the player): 16:9 until the video's own size is
       known, then that size (--fp-media-aspect, set on loadedmetadata).
       Without it the player started as a 150px strip, and collapsed to zero
       height while a poster set after the metadata was still downloading
       (slow signed thumbnails on DRM media), so it seemed to load twice.
       Ignored when the player has a set height, as both sizes are then known. */
    aspect-ratio: var(--fp-media-aspect, 16 / 9);
    display: block;
    // max-width: 100% !important; /* Ensure the video does not exceed its container */
    // max-height: 100% !important; /* Ensure the video does not exceed its container */
    object-fit: contain; /* Adjust this based on your requirement */
    overflow: hidden;
    background-color: #000; /* Fallback color */
    border-radius: var(--player-border-radius);
    /* WebKit: video composits in its own layer and can paint above later siblings unless z-order is explicit */
    position: relative;
    z-index: 0;
}

google-cast-launcher {
  width: 40px;
  height: 40px;
  cursor: pointer;
  color: #fff;
}

  
.video-overlay {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    z-index: 1;
    pointer-events: none; /* Allow clicks to pass through the overlay to the video */
}

/* Declarative slots: light-DOM children with slot="top-right" (etc.) compose here. */
.fastpix-user-slots {
    position: absolute;
    inset: 0;
    z-index: var(--user-slot-z, 6);
    pointer-events: none;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-rows: auto minmax(0, 1fr) auto;
    box-sizing: border-box;
    padding: 8px 8px calc(8px + var(--user-slot-bottom-clearance, 64px)) 8px;
    transition: none;
}

.fastpix-slot-region {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: flex-start;
    gap: 6px;
    max-width: 100%;
    min-width: 0; /* allow shrinking inside grid / flex so slotted UI can respond to narrow hosts */
    pointer-events: none;
}

.fastpix-slot-region ::slotted(*) {
    pointer-events: auto;
}

.fastpix-slot-top-left {
    grid-column: 1;
    grid-row: 1;
    align-self: start;
    justify-self: start;
}

.fastpix-slot-top-center {
    grid-column: 2;
    grid-row: 1;
    align-self: start;
    justify-self: center;
    justify-content: center;
}

.fastpix-slot-top-right {
    grid-column: 3;
    grid-row: 1;
    align-self: start;
    justify-self: end;
    justify-content: flex-end;
}

.fastpix-slot-center-left {
    grid-column: 1;
    grid-row: 2;
    align-self: center;
    justify-self: start;
    align-content: center;
}

.fastpix-slot-center-right {
    grid-column: 3;
    grid-row: 2;
    align-self: center;
    justify-self: end;
    justify-content: flex-end;
    align-content: center;
}

.fastpix-slot-bottom-left {
    grid-column: 1;
    grid-row: 3;
    align-self: end;
    justify-self: start;
    align-items: flex-end;
}

.fastpix-slot-bottom-center {
    grid-column: 2;
    grid-row: 3;
    align-self: end;
    justify-self: center;
    justify-content: center;
    align-items: flex-end;
}

.fastpix-slot-bottom-right {
    grid-column: 3;
    grid-row: 3;
    align-self: end;
    justify-self: end;
    justify-content: flex-end;
    align-items: flex-end;
}

/* Narrow player: tighter slot chrome (uses host container from :host). */
@container fp-player (max-width: 520px) {
    .fastpix-user-slots {
        padding: 5px 5px calc(5px + var(--user-slot-bottom-clearance, 64px)) 5px;
    }
    .fastpix-slot-region {
        gap: 4px;
    }
}

@container fp-player (max-width: 380px) {
    .fastpix-user-slots {
        padding: 3px 3px calc(3px + var(--user-slot-bottom-clearance, 64px)) 3px;
    }
    .fastpix-slot-region {
        gap: 3px;
    }
}

.overlay-show {
    background-color: var(--backdrop-color, transparent);
}

.parent.subtitle-container {
    opacity: 0;
}

.parent.initialized .subtitle-container {
    opacity: 1;
}

.subtitle-container.contained {
    position: absolute;
    bottom: 10%; /* Adjust this value as needed to position the subtitles */
    left: 50%;
    transform: translateX(-50%);
    /* auto width with left:50% caps the box at half the player, so cues wrapped
       into 4 narrow lines; size to the text, up to most of the player width. */
    width: max-content;
    max-width: 80%;
    box-sizing: border-box;
    pointer-events: none; /* Allows interaction with the video element */
    transition: bottom 0.6s ease; /* Smooth transition */
    text-align: center;
    background: rgba(0, 0, 0, 0.6); /* Dark enough to read over bright video */
    color: white;
    line-height: 1.3;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
    padding: 0.25em 0.5em; /* Adds some padding for better readability */
    border-radius: 3px; /* Optional: adds a slight border-radius */
    overflow-y: hidden;
}

/* Default subtitle position */
.subtitle-container.large {
    bottom: 20px; /* Adjust this value to set the default position */
    font-size: 24px;
}

/* Class to move subtitles up */
.subtitles-up .subtitle-container.large {
    bottom: 98px; /* Adjust this value to move subtitles up */
    font-size: 24px;
}

.subtitle-container.medium {
    bottom: 20px; /* Adjust this value to set the default position */
    font-size: 16px;
}

/* Class to move subtitles up */
.subtitles-up .subtitle-container.medium {
    bottom: 70px; /* Adjust this value to move subtitles up */
    font-size: 16px;
    max-height: 150px;
}

/* Small players: 8px was unreadable; 12px stays legible on a 320px player. */
.subtitle-container.mobile {
    bottom: 20px;
    font-size: 12px;
}

.subtitles-up .subtitle-container.mobile {
    bottom: 50px; /* Adjust this value to move subtitles up */
    font-size: 12px;
    max-height: 90px;
    position: absolute;
}

/* Compact players: use most of the width so long cues wrap to fewer lines. */
.subtitle-container.mobile {
    width: max-content;
    max-width: 92%;
    line-height: 1.25;
    transition: bottom 0.6s ease, filter 0.2s ease;
}

/* Compact players, controls showing: keep the centre play/skip buttons clear.
   Playing: captions step back (controls hide after 3s, then full strength).
   Paused: controls stay up, so captions move to the top at full strength. */
/* filter, not opacity: the player sets inline opacity to hide captions, and
   the two multiply, so hidden captions stay hidden. */
.parent.subtitles-up.initialized:not(.videoPaused) .subtitle-container.mobile {
    filter: opacity(0.3);
}

.parent.subtitles-up.initialized.videoPaused .subtitle-container.mobile {
    top: 8px;
    bottom: auto;
}
    
/* General ::cue styling */
::cue {
    display: none !important;
    background: none !important;
    color: transparent !important;
    text-shadow: none !important;
    box-shadow: none !important;
    border: none !important;
    outline: none !important;
}

/* Specific video::cue styling */
video::cue {
    display: none !important;
    background: none !important;
    color: transparent !important;
    text-shadow: none !important;
    box-shadow: none !important;
    border: none !important;
    outline: none !important;
}

/* Fallback for Webkit-based browsers */
video::-webkit-media-text-track-display {
    display: none !important;
    background: none !important;
    color: transparent !important;
    text-shadow: none !important;
    box-shadow: none !important;
    border: none !important;
    outline: none !important;
}

.leftControls.initialized {
    display: var(--left-controls-bottom, flex)
}

.leftControls.mobile.initialized {
    display: var(--left-controls-bottom-mobile, flex);
    bottom: 3px;
    position: absolute;
}

.bottomRightContainer.mobile.initialized {
    display: var(--bottom-right-controls-mobile, flex)
}

.controlsContainer {
    display: var(--controls, flex);
    /* Stack above WebKit video layer; fill parent so absolute children align to the player */
    position: absolute;
    inset: 0;
    z-index: 2;
    /* Full-cover layer would steal taps from <video>; pass through except on real controls */
    pointer-events: none;
}

.controlsContainer * {
    pointer-events: auto;
}

/* Inert flex row — must not block tap-to-toggle on the video */
.controlsContainer .bottomCenterDiv {
    pointer-events: none;
}

.volumeiOSButton {
    display: var(--volume-iOS-button, flex)
}

.castButton {
    /* --cast-button is the public override; --cast-button-display is set by
       the player from Chromecast availability. */
    display: var(--cast-button, var(--cast-button-display, flex));
}
    
.playlistButtonVisible {
    display: var(--playlist-button-visible, flex);
}

#decreaseTimeBtn,
#increaseTimeBtn,
.timeDisplay,
.parentVolumeDiv,
.initialplayPauseButtonStyle,
.castButton {
    border-radius: var(--border-radius);
}

#forwardSeekBtnSvg {
    height: 24px;
     width: 24px;
}

.roundedCorners {
     border-radius: 50%;
}

.bottomCenterDiv {
    display: flex
}

.initialplayPauseButtonStyle {
    display: flex;
    align-items: center;
    justify-content: center;
}

.playbackRateButtonInitial {
    height: var(--icon-height);
    width: var(--icon-width);
    color: var(--primary-color);
    font-size: 14px;
}

.playbackRateButtonInitial:hover,
.audioMenuButton:hover,
.castButton:hover,
.playlistButton:hover,
.playlistPrevButton:hover {
    background-color: var(--accent-color); /* Color on hover */
    border-radius: 2px;
}

.playbackRateButton {
    border: 1px solid transparent;
    margin-right: 3px;
    color: #100023;
}

.playbackRateButton.active {
    background-color: var(--accent-color); /* Color on hover */
    color: var(--primary-color);
    border-radius: 2px;
}

.volumeiOSButton {
    color: var(--primary-color);
}

.parent.mobile.resolution-menu {
    bottom: 36px;
    right: 0;
}

.resolution-menu {
    display: grid;
    /* Shared columns: resolution | badge + note. Rows use subgrid. */
    grid-template-columns: auto auto;
    column-gap: 6px;
    align-content: start;
    position: absolute;
    background-color: var(--primary-color);
    padding: 5px 7px;
    border-radius: 2px;
    font-size: 14px;
    color: #100023;
    bottom: 46px;
    overflow-x: hidden;
    overflow-y: auto;
    /* Open leftwards from the right-hand controls so it stays inside the player;
       max-height/max-width are set to the player's free space when it opens. */
    left: auto;
    right: 0;
    box-sizing: border-box;
}

.parent .resolution-menu .qualitySelectorButtons.qualitySelectorButtons {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: subgrid;
    align-items: center;
    padding: 6px 18px 6px 18px;
}

/* Left-aligned so 720p starts where 1080p starts. */
.resolution-menu .qualityName {
    justify-self: start;
}

.resolution-menu .qualityPlain .qualityName {
    grid-column: 1 / -1;
    justify-self: center;
}

.resolution-menu .qualityMeta {
    justify-self: start;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 1em;
}

/* Tiny filled tier pill (HD, FHD, 2K, 4K); inverts on the highlighted row. */
.qualityBadge {
    font-size: 8px;
    font-weight: 800;
    line-height: 1;
    letter-spacing: 0.04em;
    padding: 2px 3px 1px;
    border-radius: 3px;
    border: 1px solid var(--accent-color);
    background: var(--accent-color);
    color: var(--primary-color);
    text-transform: none;
}

.qualitySelectorButtons:hover .qualityBadge {
    border-color: var(--primary-color);
    background: var(--primary-color);
    color: var(--accent-color);
}

.qualityNote {
    font-size: 10px;
    font-weight: normal;
    opacity: 0.65;
    text-transform: none;
}

/* Small players: same sizing as the glass theme (13px text, 25px rows). */
.mobile > .resolution-menu {
    font-size: 13px;
    padding: 4px 6px;
}

.parent .mobile > .resolution-menu .qualitySelectorButtons.qualitySelectorButtons {
    padding: 4px 14px 4px 20px;
    margin: 1px 0;
}

.title,
.title-on-demand {
    display: none;
    color: var(--primary-color);
}

.title-on-demand.initialized {
    display: var(--title, flex);
    align-items: center;
    justify-content: center;
    margin-left: 10px;
    font-weight: 600;
}

.title-on-demand.mobile.initialized {
     display: none;
 }

.title.initialized {
    display: var(--title, flex);
    align-items: center;
    justify-content: center;
    margin-left: 60px;
    font-weight: 600;
    font-size: 14px;
}

.liveTag {
    position: absolute;
    color: #F5F5F5;
    margin-right:90px;
    padding: 2px 12px;
    font-size: 14px;
    font-weight: 600;
}

.liveTag::before {
    display: block;
    content: "";
    width: 6px;
    height: 6px;
    border-radius: 50%;
    position: absolute;
    left: 0px;
    top: calc(50% - 3px);
    background-color: red;
}

.parentTextContainer {
    display: none;
    position: absolute;
    padding: 10px 20px;
    left: 0;
    top: 10px;}

.parent.initialized .parentTextContainer {
    display: flex;
    flex-direction: row;
    width: 100%;
    justify-content: space-between;
    align-items: center;
}

.title.initialized {
    display: var(--title, flex);
    align-items: center;
    justify-content: center;
}

.qualitySelectorButtons,
.audioSelectorButtons,
.subtitleSelectorButtons,
.offSubtitles {
    padding: 6px 10px 6px 20px;
    position: relative;
    white-space: nowrap;
    text-overflow: ellipsis;
    text-transform: capitalize; 
}

.parent.initialized.mobile .qualitySelectorButtons,
.parent.initialized.mobile .audioSelectorButtons,
.parent.initialized.mobile .subtitleSelectorButtons,
.parent.initialized.mobile .offSubtitles {
    padding: 6px 10px 6px 15px;
}

.qualitySelectorButtons:hover,
.audioSelectorButtons:hover,
.subtitleSelectorButtons:hover,
.offSubtitles:hover {
    border-radius: 2px;
    background: var(--accent-color);
    color: var(--primary-color);
}

.playbackRateButton {
    color: #10023;
}

.playbackRateButton:hover {
    border-color: var(--accent-color); /* Color on hover */
    border-radius: 2px;
}

#playPauseAferClickBreakPoint {
    align-items: center;
    justify-content: center;
}

#playPauseAferClickBreakPoint:hover {
    border-radius:2px;
    transition: background-color 0.2s ease-in;
}

.parent {
    position: relative;             /* Anchor bottom gradient to the player */
    display: flex;
    row-gap: 1.875rem;
    height: 100%;
    overflow: hidden;               /* Keep gradient inside rounded corners */
    /* Do not transition layout properties: animating width/height on load made absolute overlays (user slots) drift. */
    transition: none;
}

.parent::after {
    content: "";
    position: absolute;
    bottom: 0;
    left: 0;
    width: 100%;
    height: 140px;
    /* Deep at the controls, easing out smoothly so there is no visible band. */
    background: linear-gradient(
        to top,
        rgba(0, 0, 0, 0.62) 0%,
        rgba(0, 0, 0, 0.38) 35%,
        rgba(0, 0, 0, 0.14) 70%,
        rgba(0, 0, 0, 0) 100%
    );
    pointer-events: none; /* Allow clicks to pass through the gradient background */
    /* Same corners as the video (square unless --player-border-radius is set). */
    border-radius: 0 0 var(--player-border-radius) var(--player-border-radius);
}

#playPauseButtonId:hover {
    background-color: blue;
    border-radius: 2px;
    transition: background-color 0.3s ease-in;
}

.playbackRatesButton:hover,
.playlistNextButton:hover {
    background-color: var(--accent-color);
    color: var(--primary-color);
}
    
.parentVolumeDiv {
    display: none;
    flex-direction: row;
    /* position: absolute; */
    width: auto;
    justify-content: space-between;
    align-items: center;
}

#parentVolumeDivResponse {
    display: flex;
    flex-direction: row;
    position: absolute;
    left: 5%;
    width: auto;
    justify-content: space-between;
     align-items: center;
    bottom: 0;
}

#forwardRewindControlsWrapperResponsive,
#forwardRewindControlsWrapperMini {
    z-index: 1;
    position: absolute;
    width: 120px;
    left: 50%;
    bottom: 50%;
    transform: translateX(-50%);
    display: flex;
    justify-content: space-between;
}

#forwardRewindControlsWrapperMd {
    display: flex;
    flex-direction: row;
}

.qualitySelectorButtons.active::before,
.audioSelectorButtons.active::before,
.subtitleSelectorButtons.active::before,
.offSubtitles.active::before {
    display: block;
    content: "";
    width: 6px;
    height: 6px;
    border-radius: 50%;
    position: absolute;
    left: 5px;
    top: calc(50% - 3px);
    background-color: var(--accent-color);
}

.qualitySelectorButtons.active:hover::before,
.audioSelectorButtons.active:hover::before,
.subtitleSelectorButtons:hover::before,
.offSubtitles.active:hover::before {
    background-color: var(--primary-color);
}

.qualitySelectorButtons.active,
.audioSelectorButtons.active,
.subtitleSelectorButtons.active,
.offSubtitles.active {
    font-weight: bold;
}

.forwardRewindControlsWrapper {
    display: flex;
}

.playPauseBeforeClick {
    display:flex;
    align-items: center;
    justify-content: center;
    position: absolute;
    bottom: 50%;
    left: 45%;
    color: var(--primary-color);
    height: 40px;
    width: 40px;
    border-radius: 50%;
}

.playPauseBeforeClick:hover,
.resolutionMenuButton:hover {
    background-color: var(--accent-color);
}

.volumeButton {
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--border-radius);
}

.volumeButton:hover {
    background-color: var(--accent-color);
}

.bottomRightContainer {
    display: none;
    flex-direction: row;
    position: absolute;
    right: 20px;
    width: auto;
    justify-content: space-between;
    align-items: center;
    bottom: 0;
    /* Holds the settings menus: above the centre play button (inline 1500) and
       cart button (1600) so an open menu is never painted over; below the seek
       preview (1700), post-play overlay (2000) and spinner (9999). */
    z-index: 1650;
}

.bottomRightContainer.initialized {
    display: var(--bottom-right-controls, flex);
}

#bottomRightDivMd {
bottom: 10px;
    right: 18px;
}

#increaseTimeBtn,
#decreaseTimeBtn {
    display: inline-flex;
    justify-content: center;
    align-items: center;
}

#increaseTimeBtn:hover,#decreaseTimeBtn:hover {
    background-color: var(--accent-color);
    border-radius: 2px;
}

.subtitle-menu,
.audio-menu {
    display: flex;
    flex-direction: column;
    position: absolute;
    background-color: var(--primary-color);
    padding: 5px 7px;
    border-radius: 2px;
    font-size: 14px;
    color: #100023;
    bottom: 46px;
    overflow-x: hidden;
    overflow-y: auto;
    /* Open leftwards from the right-hand controls so it stays inside the player;
       max-height/max-width are tightened to the player's free space on open. */
    left: auto;
    right: 0;
    max-width: 180px;
    box-sizing: border-box;
    white-space: nowrap;
    text-overflow: ellipsis;
}

/* Long track names end in "…" (full name in the tooltip) instead of being cut. */
.subtitle-menu > button,
.audio-menu > button {
    flex-shrink: 0;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    text-align: left;
}

/* Small players: tighter rows so more of the list fits above the controls. */
.mobile > .subtitle-menu,
.mobile .audio-menu {
    font-size: 13px;
    padding: 4px 6px;
}

.parent .mobile > .subtitle-menu > button.subtitleSelectorButtons,
.parent .mobile > .subtitle-menu > button.offSubtitles,
.parent .mobile .audio-menu > button.audioSelectorButtons {
    padding: 4px 10px 4px 20px;
    margin: 1px 0;
}

/* ---- Settings-menu theme pieces: hidden in the classic theme ---- */
.menuHeader,
.qualityRecommended,
.qualityMoreToggle {
    display: none;
}

/* ---- menu-theme="glass": translucent panel, accent + primary colours ---- */
.parent.menuThemeGlass :is(.resolution-menu, .audio-menu, .subtitle-menu) {
    /* Frosted mid-grey; override with --menu-glass-background / --menu-glass-blur. */
    background: var(--menu-glass-background, rgba(60, 60, 70, 0.32));
    -webkit-backdrop-filter: blur(var(--menu-glass-blur, 24px)) saturate(160%);
    backdrop-filter: blur(var(--menu-glass-blur, 24px)) saturate(160%);
    color: var(--primary-color) !important;
    border: 1px solid rgba(255, 255, 255, 0.16);
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.45);
    border-radius: 10px;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
    padding: 4px 6px 6px;
    font-size: 13px;
    bottom: 50px;
}

.parent.menuThemeGlass .menuHeader {
    display: flex;
    align-items: center;
    gap: 6px;
    grid-column: 1 / -1;
    padding: 6px 2px 7px 6px;
    margin-bottom: 4px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.16);
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
    cursor: default;
}

.menuHeaderIcon {
    display: inline-flex;
    width: 14px;
    height: 14px;
    flex-shrink: 0;
}

/* The audio menu sits inside its toggle button, whose icon rules would
   otherwise resize and shift these icons. */
.parent .menuHeader svg {
    display: block;
    width: 100% !important;
    height: 100% !important;
    margin: 0 !important;
    transform: none !important;
    filter: none !important;
}

.menuHeaderTitle {
    line-height: 1;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
}

.menuHeaderClose {
    display: inline-flex;
    width: 18px;
    height: 18px;
    padding: 3px;
    margin-left: 8px;
    flex-shrink: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: inherit;
    opacity: 0.7;
    cursor: pointer;
}

.menuHeaderClose:hover {
    opacity: 1;
    background: rgba(255, 255, 255, 0.12);
}

/* Rows: light text, soft hover, accent-tinted selection with a check mark. */
.parent.menuThemeGlass :is(.qualitySelectorButtons, .audioSelectorButtons, .subtitleSelectorButtons, .offSubtitles) {
    /* Room for the check mark: mark at 9-15px, text from 26px. */
    padding-left: 26px !important;
    color: var(--primary-color);
    background: transparent;
    border-radius: 6px;
    margin: 1px 0;
}

.parent.menuThemeGlass :is(.qualitySelectorButtons, .audioSelectorButtons, .subtitleSelectorButtons, .offSubtitles):hover {
    background: rgba(255, 255, 255, 0.12);
    color: var(--primary-color);
    border-radius: 6px;
}

.parent.menuThemeGlass :is(.qualitySelectorButtons, .audioSelectorButtons, .subtitleSelectorButtons, .offSubtitles).active {
    background: color-mix(in srgb, var(--accent-color) 55%, transparent);
    font-weight: 600;
}

.parent.menuThemeGlass :is(.qualitySelectorButtons, .audioSelectorButtons, .subtitleSelectorButtons, .offSubtitles).active::before,
.parent.menuThemeGlass :is(.qualitySelectorButtons, .audioSelectorButtons, .subtitleSelectorButtons, .offSubtitles).active:hover::before {
    width: 3px;
    height: 7px;
    left: 10px;
    top: calc(50% - 5px);
    border-radius: 0;
    background: transparent;
    border: solid var(--primary-color);
    border-width: 0 2px 2px 0;
    transform: rotate(45deg);
}

.parent.menuThemeGlass .subtitleSelectorButtons:not(.active):hover::before {
    background: transparent;
}

/* Playback speed menu and playlist panel: same glass panel as the others. */
.parent.menuThemeGlass :is(.playbackRate-menu, .playlist-panel) {
    background: var(--menu-glass-background, rgba(60, 60, 70, 0.32));
    -webkit-backdrop-filter: blur(var(--menu-glass-blur, 24px)) saturate(160%);
    backdrop-filter: blur(var(--menu-glass-blur, 24px)) saturate(160%);
    color: var(--primary-color);
    border: 1px solid rgba(255, 255, 255, 0.16);
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.45);
    border-radius: 10px;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
    padding: 4px 6px 6px;
    font-size: 13px;
}

/* Speed: a vertical list like the other glass menus (classic is a row). */
.parent.menuThemeGlass .playbackRate-menu {
    flex-direction: column;
    min-width: 150px;
}

.parent.menuThemeGlass .playbackRateButton {
    position: relative;
    display: block;
    width: 100%;
    text-align: left;
    /* Inline padding is set per button; room for the check mark. */
    padding: 4px 14px 4px 26px !important;
    margin: 1px 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--primary-color);
    font-size: 13px;
    cursor: pointer;
}

.parent.menuThemeGlass .playbackRateButton:hover {
    background: rgba(255, 255, 255, 0.12);
    border-radius: 6px;
}

.parent.menuThemeGlass .playbackRateButton.active {
    background: color-mix(in srgb, var(--accent-color) 55%, transparent);
    font-weight: 600;
}

.parent.menuThemeGlass .playbackRateButton.active::before {
    display: block;
    content: "";
    position: absolute;
    width: 3px;
    height: 7px;
    left: 10px;
    top: calc(50% - 5px);
    border: solid var(--primary-color);
    border-width: 0 2px 2px 0;
    transform: rotate(45deg);
}

/* Playlist rows: light text, soft hover, accent-tinted current item. */
.parent.menuThemeGlass .playlist-item {
    color: var(--primary-color);
    border-color: transparent;
    margin-bottom: 4px;
}

.parent.menuThemeGlass .playlist-item:hover {
    background: rgba(255, 255, 255, 0.12);
    border-color: transparent;
}

.parent.menuThemeGlass .playlist-item.selected,
.parent.menuThemeGlass .playlist-item.selected:hover {
    background: color-mix(in srgb, var(--accent-color) 55%, transparent);
    color: var(--primary-color);
}

/* Quality rows read left to right in the glass theme. */
.parent.menuThemeGlass .resolution-menu .qualityName,
.parent.menuThemeGlass .resolution-menu .qualityPlain .qualityName {
    grid-column: 1;
    justify-self: start;
}

.parent.menuThemeGlass .qualitySelectorButtons:hover .qualityBadge {
    border-color: var(--accent-color);
    background: var(--accent-color);
    color: var(--primary-color);
}

.parent.menuThemeGlass .qualityRecommended {
    display: inline-block;
    grid-column: 2;
    justify-self: end;
    font-size: 8px;
    font-weight: 700;
    letter-spacing: 0.02em;
    line-height: 1;
    padding: 3px 6px;
    border-radius: 999px;
    background: var(--accent-color);
    color: var(--primary-color);
}

.parent.menuThemeGlass .resolution-menu:not(.expanded) .qualityMoreRow:not(.active) {
    display: none;
}

.parent.menuThemeGlass .qualityMoreToggle {
    display: flex;
    grid-column: 1 / -1;
    align-items: center;
    justify-content: center;
    gap: 5px;
    margin-top: 4px;
    padding: 7px 0 3px;
    border: 0;
    border-top: 1px solid rgba(255, 255, 255, 0.16);
    background: transparent;
    color: var(--primary-color);
    opacity: 0.8;
    font-size: 11px;
    cursor: pointer;
}

.parent.menuThemeGlass .qualityMoreToggle:hover {
    opacity: 1;
}

.parent.menuThemeGlass .resolution-menu.expanded .qualityMoreChevron {
    transform: rotate(180deg);
}

.timeDisplay {
    font-family: sans-serif;
    font-size: 0.875rem;
    color: var(--primary-color);
    padding: 0px 5px;
    white-space: nowrap;
    border-radius: var(--border-radius);
}

#playPauseButtonHeightWidth {
    position: absolute;
    bottom: 50%;
}

/* Additional styling for each button */
.fullScreenButton:hover,
.pipButton:hover,
.ccButton:hover {
    background-color: var(--accent-color);}

/* A message is on screen: don't spin behind its text. */
.parent:has(> .errorContainer) .spinner {
    visibility: hidden;
}

.spinner {
    border: 4px solid rgba(0, 0, 0, 0.1);
    border-left-color: var(--accent-color);
    border-radius: 50%;
    width: 30px;
    height: 30px;
    animation: spin 0.5s linear infinite; /* Changed duration to 0.5s */
    position: absolute; /* Position the spinner relative to the viewport */
    top: 50%; /* Align the spinner vertically at the center of the viewport */
    left: 50%; /* Align the spinner horizontally at the center of the viewport */
    transform: translate(-50%, -50%); /* Center the spinner precisely */
    z-index: 9999; /* Ensure the spinner is on top of other elements */
}

@keyframes spin {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
}

.retryButton {
    color: var(--accent-color);
}


/* Default styles for volume controls */
.volumeControl {
    width: 3.5rem; /* Adjust width as needed */
    display: inline-block;
    -webkit-appearance: none;
    border-radius: 0.313rem;
    height: 3px;
    background: linear-gradient(to right, var(--primary-color) 0%, var(--primary-color) 100%, #ddd 50%, #ddd 100%);
}

/* iOS volume mode: when iOS-specific button is active, hide standard slider/button */
.parentVolumeDiv.volumeControliOS .volumeControl,
.parentVolumeDiv.volumeControliOS .volumeButton {
    display: none !important;
}
.parentVolumeDiv.volumeControliOS .volumeiOSButton {
    display: flex !important;
}

/* Styling the volume control thumb */
.volumeControl::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 10px; /* Adjust thumb width as needed */
    height: 10px; /* Adjust thumb height as needed */
    background-color: var(--primary-color); /* Thumb color */
    border-radius: 50%; /* Make thumb round */
    cursor: pointer; /* Show pointer cursor */
    position: relative; /* Required for positioning the dot */
}

/* Styling the volume control thumb on hover */
.volumeControl:hover::-webkit-slider-thumb {
    visibility: visible; /* Show the thumb on hover */
}

/* Additional styles for the thumb */
.volumeControl::-webkit-slider-thumb::before {
    content: ""; /* No content for the pseudo-element */
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 6px; /* Adjust the size of the dot as needed */
    height: 6px; /* Adjust the size of the dot as needed */
    background-color: white; /* Color of the dot */
    border-radius: 50%;
 }

/* Styling the volume control thumb for Firefox */
.volumeControl::-moz-range-thumb {
    width: 10px; /* Adjust thumb width as needed */
    height: 10px; /* Adjust thumb height as needed */
    background-color: var(--primary-color); /* Thumb color */
    border-radius: 50%; /* Make thumb round */
    cursor: pointer; /* Show pointer cursor */
    border: none; /* Remove default border */
    -moz-appearance: none; /* Remove default styling */}

/* Additional styles for the thumb */
.volumeControl::-moz-range-thumb::before {
    content: ""; /* No content for the pseudo-element */
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 6px; /* Adjust the size of the dot as needed */
    height: 6px; /* Adjust the size of the dot as needed */
    background-color: var(--accent-color); /* Color of the dot */
    border-radius: 50%;
}

.playPauseButton {
    background-color: rgba(255, 255, 255, 0.1);
    border: none;
    cursor: pointer;
    fill: white;
    outline: none;
    width: 3.75rem;
    height: 3.75rem;
    border-radius: 50%;
    color: white;
    display: flex;
    justify-content: center;
    align-items: center;
    position: absolute;
    bottom: 45%;
}

.playPauseButton:hover {
    background-color: var(--accent-color);
}

#playBackAfterClick {
    background-color: rgba(255, 255, 255, 0.1)
    right: 45%;
    width: 2.5rem;
    height: 2.5rem;
    bottom: 0%;
}

#playBackAfterClick:hover {
    background-color: var(--accent-color);
}

.timeDisplay:hover {
    background-color: var(--accent-color);
}

/* Skip Intro button */
.skipIntroButton,
.nextEpisodeButton {
    position: absolute;
    bottom: 60px; /* slightly above the progress bar */
    background-color: #f5f5f5;
    color: black;
    font-weight: 600;
    padding: 6px 12px;
    border: none;
    border-radius: 3px;
    cursor: pointer;
    display: none;
    z-index: 1500;
    font-size: 14px;
    transition: background-color 150ms ease, color 150ms ease;
}



.controlsContainer .skipIntroButton:hover,
.controlsContainer .nextEpisodeButton:hover {
  background-color: var(--accent-color);
  color: #f5f5f5;
}

.skipIntroButton {
    left: 20px;
}

.nextEpisodeButton {
    right: 20px;
}

.progressBar.initialized {
    display: var(--progress-bar, flex);
    /* When --progress-bar-invisible: 1, bar is hidden but still receives hover/click for timestamp preview */
    opacity: calc(1 - var(--progress-bar-invisible, 0));
    pointer-events: auto;
 }

.progressBar.initialized.mobile {
    display: var(--progress-bar, flex);
    opacity: calc(1 - var(--progress-bar-invisible, 0));
    pointer-events: auto;
}

/* Only Firefox */
@supports (-moz-appearance:none) {
    .pipButton {
        display: var(--pip-button, none) !important;
        visibility: hidden !important;
        opacity: 0 !important;
        pointer-events: none !important;
    }
}

#progressBar {
    position: absolute;
    height: 4.5px;
    bottom: var(--seekbar-bottom, 46px);
    left: 20px;
    right: 20px;
    margin: 0;
    padding: 0;
    cursor: pointer;
    -moz-appearance: none;
}

#progressBarResponsiveMd {
    position: absolute;
    height: 3.5px;
    bottom: var(--seekbar-bottom, 46px);
    left: 20px;
    right: 20px;
    cursor: pointer;
    width: calc(100% - 40px);
}

.chapter-marker-mini {
    height: 4.5px;
    bottom: 35px;
    position: absolute;
    left: 0;
    width: 1px;
    background-color: rgba(0, 0, 0, 0.4);
}

.chapter-marker-md {
    bottom: 47px;
    height: 4.5px;
    position: absolute;
    left: 0;
    width: 2.5px;
    background-color: rgba(0, 0, 0, 0.4); 
}

.chapter-marker-lg {
    bottom: 46px;
    height: 4.5px;
    position: absolute;
    left: 0;
    width: 2.5px;
    background-color: rgba(0, 0, 0, 0.4);
} 

.progressBar {
    display: none;
    -webkit-appearance: none;
    border-radius: 0.313rem;
    height: 3px;
    width: calc(100% - 40px);
    -moz-appearance: none;
    cursor: pointer;
    background-color: var(--progress-bar-track-unfilled);
}

/* Seekbar thumb — WebKit */
.progressBar::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 12px;
    height: 12px;
    background-color: var(--accent-color);
    border-radius: 50%;
    cursor: pointer;
    visibility: hidden;
    /* Center the 12px thumb on the 3px track */
    margin-top: -2px;
}

/* Show thumb on hover */
.progressBar:hover::-webkit-slider-thumb {
    visibility: visible;
}

/* Seekbar thumb — Firefox */
.progressBar::-moz-range-thumb {
    -moz-appearance: none;
    width: 12px;
    height: 12px;
    background-color: var(--accent-color);
    border-radius: 50%;
    cursor: pointer;
    visibility: hidden;
    border: none;
}

/* Show thumb on hover — Firefox */
.progressBar:hover::-moz-range-thumb {
    visibility: visible;
    -moz-appearance: none;
}

/* Additional styles for the thumb in Firefox */
.progressBar::-moz-range-thumb::before {
    content: ""; /* No content for the pseudo-element */
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 6px; /* Adjust the size of the dot as needed */
    height: 6px; /* Adjust the size of the dot as needed */
    background-color: var(--accent-color); /* Color of the dot */
    border-radius: 50%;
    -moz-appearance: none;
}

#mediaFullScreenResponsiveMd {
    position: absolute;
    bottom: 9.1px;
    right: 0;
    height: 24px;
    width: 30px;
    border-radius: 2px;
}

#mediaFullScreenResponsiveMd:hover {
    background-color: var(--accent-color);
}

#pipButtonResponsiveMd {
    position: absolute;
    bottom: 9.1px;
    right: 0;
    height: 24px;
width: 30px;
}

#pipButtonResponsiveMd:hover {
    background-color: #
}

#bottomRightDivResponsive {
    position: absolute;
    right: 10px;
    bottom: 10px;
}

.mobile #bottomRightDivResponsive {
    bottom: 3px;
}

.mobile #bottomRightDivResponsive .pipButton,
.mobile #bottomRightDivResponsive .playbackRateButtonInitial {
    display: none;
}

.mobile #progressBarResponsive {
    bottom: var(--seekbar-bottom, 33px) !important;
}

#timeDisplayResponsiveMd {
    position: absolute;
    bottom: 8px;
    font-size: 0.875rem;
    left: 126px;
    color: var(--primary-color);
    font-family: Arial, sans-serif;
    padding: 4px;
    border-radius: 2px;
}

#timeDisplayResponsiveMd:hover {
    background-color: var(--accent-color);
}

#forwardSeekInHeightWidth {
    position: absolute;
    bottom: 1px;
    left: 60%;
}

#backwardSeekInHeightWidth {
    position: absolute;
    bottom: 50%;
    right: 60%;
}

#mediaFullScreenResponsiveHeightWidth,
#pipButtonHeightWidth {
    bottom: 0%;
}

/* Seek bar: slim at rest, thicker under a mouse so it is easy to grab. The
   transparent top/bottom border widens the click area without moving the
   visible track (the negative margins cancel it out). :is() outranks the
   per-layout #id height rules above. */
.progressBar:is(#progressBar, #progressBarResponsiveMd, #progressBarResponsive, #progressBarMini, #progressBarResponsiveHeightWidth) {
    height: var(--seekbar-height, 3px);
    box-sizing: content-box;
    border-top: 6px solid transparent;
    border-bottom: 6px solid transparent;
    margin-top: -6px;
    margin-bottom: -6px;
    /* !important: the fill is set as an inline background shorthand, which
       would reset the clip and paint under the transparent borders. */
    background-clip: padding-box !important;
    transition: height 0.15s ease;
}

@media (hover: hover) {
    .progressBar:is(#progressBar, #progressBarResponsiveMd, #progressBarResponsive, #progressBarMini, #progressBarResponsiveHeightWidth):hover {
        height: var(--seekbar-height-hover, 5px);
    }
}

/* Browsers centre the thumb on the track themselves and snap it to whole
   pixels, so it is exactly centred only when (thumb - track) is even:
   13px on the 5px hovered track. No margin, which would shift the centring. */
.progressBar:is(#progressBar, #progressBarResponsiveMd, #progressBarResponsive, #progressBarMini, #progressBarResponsiveHeightWidth)::-webkit-slider-thumb {
    width: 13px;
    height: 13px;
    margin-top: 0;
}

.progressBar:is(#progressBar, #progressBarResponsiveMd, #progressBarResponsive, #progressBarMini, #progressBarResponsiveHeightWidth)::-moz-range-thumb {
    width: 13px;
    height: 13px;
}

/* Same visual weight as the 1.8-stroke icons next to it. */
.playbackRateButtonInitial {
    font-weight: 500;
}

/* One control colour for every icon, the time, the playback rate and the
   volume slider (full --primary-color; override --fp-control-color to tint).
   Set as a colour, not opacity, because the player fades controls in and
   out with opacity. !important: several icons get their colour from
   id-based rules. Menus and panels keep --primary-color untouched. */
:host {
    --fp-control-color: var(--primary-color);
}

:is(.playlistPrevButton, .playlistNextButton, .initialPlayBigButton, .playPauseButton, .decreaseTimeBtn, .increaseTimeBtn, .volumeButton, .volumeiOSButton, .resolutionMenuButton, .playlistButton, .ccButton, .audioMenuButton, .castButton, .airplayButton, .pipButton, .fullScreenButton) svg,
.timeDisplay,
.playbackRateButtonInitial {
    color: var(--fp-control-color) !important;
    transition: color 0.15s ease;
}



:is(.playlistPrevButton, .playlistNextButton, .initialPlayBigButton, .playPauseButton, .decreaseTimeBtn, .increaseTimeBtn, .volumeButton, .volumeiOSButton, .resolutionMenuButton, .playlistButton, .ccButton, .audioMenuButton, .castButton, .airplayButton, .pipButton, .fullScreenButton):is(:hover, :focus-visible) svg,
.playbackRateButtonInitial:hover {
    color: var(--primary-color) !important;
}

.volumeControl::-webkit-slider-thumb {
    background-color: var(--fp-control-color);
}

.volumeControl::-moz-range-thumb {
    background-color: var(--fp-control-color);
}

#progressBar:hover {
    cursor: pointer;
}

#progressBarResponsive {
    position: absolute;
    bottom: var(--seekbar-bottom, 2.5rem);
    height: 4px;
    left: 20px;
    right: 20px;
}

#playPauseButtonResponsive {
    display:flex;
    align-items: center;
    justify-content: center;
    position: absolute;
    bottom: 45%;
    left: 45%;
    color: var(--primary-color);
    height: 40px;
    width: 40px;
    border-radius: 50%;
}

#initialPlayButton {
    display: flex;
     align-items: center;
    justify-items: center;
}

#progressBarMini {
    position: absolute;
    height: 3px;
    width: 84%;
    bottom: var(--seekbar-bottom, 40px);
    display: none;
}

#bottomRightDivMini {
    display: none;
}

#parentVolumeMini {
    bottom: 0;
}

#pipButtonMini, #fullScreenButtonMini {
    position: absolute;
    bottom: 1px;
}

#bottomRightContainerMini {
    bottom: 40px;
}

#progressBarResponsiveHeightWidth {
    position: absolute;
    bottom: 3.75rem;
    height: 0.25 rem;
    width: 96%;
    right: 2%;
    left: 2%;
}

#timeDisplayHeightWidth {
    position: absolute;
    bottom: 3.75rem;
    font-size: 0.875rem;
    right: 2%;
    color: var(--primary-color);
    font-family: Arial, sans-serif;
    display: none; /* Legacy click timestamp UI – disabled in favor of hover pill */
}

#bottomRightDiv {
    position: absolute;
    bottom: 10px;
}

/* for screens/video width less <=481 */
#pipButtonResponsive {
    position: absolute;
    bottom: 12px;
    right: 0;
    height: 24px;
    width: 30px;
}

#pipButtonResponsive:hover {
    background-color: var(--accent-color);
}

#mediaFullScreenResponsive {
    bottom: 12px;
    right: 0;
    height: 24px;
    width: 30px;
}

#mediaFullScreenResponsive:hover {
    background-color: var(--accent-color);
}

#play:hover,
#pause:hover {
    background-color: rgba(255, 255, 255, 0.1)
}

#fowardSeekInsecs {
    background-color: transparent;
    border: gray
    cursor: pointer;
    fill: green;
    outline: none;
    width: 24px;
    height: 30px;
    border-radius: 50%;
    color: white;
    display: flex;
    justify-content: center;
    align-items: center;
    font-size: 0.875;
    position: absolute;
    bottom: 50%; /* Default bottom position */
    left: 54%;
}

#backwardSeekInsecs {
    position: absolute;
    bottom: 50%;
    right: 57%;
    height: 30px;
}

#playPauseButtonResponsiveMd {
    position: absolute;
    bottom: 45%;
    left: 45%;
    color: var(--primary-color);
    height: 2.875rem;
    width: 2.875rem;
    background-color: rgba(255, 255, 255, 0.1);
    border-radius: 50%;
}

#backwardSeekInsecsMd {
    position: absolute;
    bottom: 10px;
    left: 61px;
    height: 24px;
    width: 30px;
}

#backwardSeekInsecsMd:hover {
    background-color: var(--accent-color);
}

#fowardSeekInsecsMd {
    border: gray;
    cursor: pointer;
    fill: green;
    outline: none;
    height: 24px;
    width: 30px;
    color: white;
    display: flex;
    justify-content: center;
    align-items: center;
    font-size: 0.875;
    position: absolute;
    bottom: 10px; /* Default bottom position */
    left: 93px;
}

#fowardSeekInsecsMd:hover {
    background-color: var(--accent-color);
}

#mediaFullScreenLandscape {
    background-color: transparent;
    border: gray;
    cursor: pointer;
    fill: white;
    outline: none;
    width: 2.5rem;
    height: 2.5rem;
    border-radius: 20%;
    color: white;
    display: flex;
    justify-content: center;
    align-items: center;
}

#timeControlButtonIncrease {
    background-color: transparent;
    border: gray;
    cursor: pointer;
    outline: none;
    border-radius: 2px;
    width: 30px;
    height: 24px;
    color: white;
    display: flex;
    justify-content: center;
    align-items: center;
    position: absolute;
    bottom: 10px;
    left: 8.5%;
    font-size: 0.875rem;
}

#timeControlButtonDecrease {
    background-color: transparent;
    border: gray;
    cursor: pointer;
    outline: none;
    border-radius: 2px;
    width: 30px;
    height: 24px;
    color: white;
    display: flex;
    justify-content: center;
    align-items: center;
    position: absolute;
    bottom: 10px;
    left: 6%;
    font-size: 0.875rem;
}

#timeControlButtonIncrease:hover,
#timeControlButtonDecrease:hover {
    background-color: var(--accent-color);
}

.retryButton, button {
    background: none;
    border: none;
    padding: 0;
    margin: 0;
    font-family: inherit;
    font-size: inherit;
    color: inherit;
    cursor: pointer;
    outline: none; /* Prevents default focus outline */
}

.leftControls {
    display: none;
    position: absolute;
    left: 50px;
    bottom: 10px;
    flex-direction: row;
    align-items: center;
    z-index: 4;
}

.leftControls.mobile {
    display: none;
    position: absolute;
    left: 10px;
    bottom: 3px;
    flex-direction: row;
    align-items: center;
    z-index: 4;
}

.mobileControls {
     display: none;
    position: absolute;
    width: 100%;
    height: 40px;
    bottom: calc(50% - 18px);
    align-items: center;
    justify-content: center;
    left: 0;
}

.parent.initialized .mobileControls {
    display: var(--middle-controls-mobile, flex);
}

.parent.mobile.initialized .title {
    display: none;
}

.parent.mobile.initialized .title-on-demand {
    display: none;
}

.mobile .title {
     display: none;
}

.mobile .playbackRateButtonInitial,
.mobile .pipButton {
    display: none;
}

.pipButton {
display: none;
}

.live-stream {
    --backward-button: none;
    --forward-button: none;
}
    
.mobileControlsButtonsBlock {
    display: none;
    flex-direction: row;
    align-items: center;
}

.mobileControlsButtonsBlock #increaseTimeBtn,
.mobileControlsButtonsBlock #decreaseTimeBtn,
.mobileControlsButtonsBlock #increaseTimeBtn svg,
.mobileControlsButtonsBlock #decreaseTimeBtn svg,
.mobileControlsButtonsBlock .playlistPrevButton,
.mobileControlsButtonsBlock .playlistNextButton,
.mobileControlsButtonsBlock .playlistPrevButton svg,
.mobileControlsButtonsBlock .playlistNextButton svg,
.castButton svg {
    width: 30px !important;
    height: 30px !important;
}

.mobileControlsButtonsBlock #increaseTimeBtn  {
    margin-left: 25px;
}

.mobileControlsButtonsBlock #decreaseTimeBtn {
    margin-right: 25px;
}

.mobileControlsButtonsBlock .playlistPrevButton {
    margin-right: 20px;
}
.mobileControlsButtonsBlock .playlistNextButton {
 margin-left: 20px;
}


.timeDisplay {
    height: var(--button-height);
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: var(--secondary-color);
}

/* All Icons */
.initialPlayBigButton.initialized svg,
#decreaseTimeBtn svg,
#increaseTimeBtn svg,
.parentVolumeDiv svg,
.playbackRateButtonInitial svg,
.ccButton svg,
.pipButton svg,
.fullScreenButton svg,
.resolutionMenuButton svg,
#audioMenuButton svg,
.default-icon,
.castButton svg,
.playlistNextButton svg,
.playlistPrevButton svg,
.playlistButton svg,
.volumeiOSButton {
     width: var(--icon-width);
     height: var(--icon-height);
}

/* All Icon Buttons */
.initialPlayBigButton.initialized:not(.mobile),
#decreaseTimeBtn,
#increaseTimeBtn,
.playbackRateButtonInitial,
.ccButton,
.pipButton,
.fullScreenButton,
.volumeButton,
.resolutionMenuButton,
.audioMenuButton,
.castButton,
.playlistNextButton,
.playlistButton,
.playlistPrevButton,
.default-button {
    width: var(--button-width);
    height: var(--button-height);
    background-color: var(--secondary-color);
    border-radius: var(--border-radius);
    color: var(--primary-color);
    bottom: 10px;
}

.initialplayPauseButtonStyle svg,
#decreaseTimeBtn svg,
#increaseTimeBtn svg,
.parentVolumeDiv svg,
.playbackRateButtonInitial svg,
.ccButton svg,
.pipButton svg,
.fullScreenButton svg,
.volumeiOSButton svg,
.playlistNextButton svg,
.playlistButton svg,
.timeDisplay {
    color: var(--primary-color);
}

.initialPlayBigButton:not(.initialized),
.initialPlayBigButton.initialized.mobile {
    width: var(--button-big-width);
    height: var(--button-big-height);
    border-radius: 50%;
    display: var(--initial-play-button, flex);
    align-items: center;
    justify-content: center;
    left: calc(50% - (var(--button-big-width) / 2));
    bottom: calc(50% - (var(--button-big-height) / 2));
    background-color: transparent;
}

.initialPlayBigButton.initialplayPauseButtonStyle.initialized.showPlayButton {
    display: var(--play-button-initialized, flex) !important;
}

.initialPlayBigButton.initialplayPauseButtonStyle.initialized.showPlayButton.mobile {
    display: var(--mobile-play-button-initialized, flex) !important;
}

.initialPlayBigButton.initialized:not(.mobile) {
    left: 20px;
}

.initialPlayBigButton svg {
    width: var(--icon-big-width);
    height: var(--icon-big-height);
}

.initialPlayBigButton.initialized svg {
    width: var(--icon-width);
    height: var(--icon-height);
}

/* Compact layout: the centre play icon matches the skip and playlist icons around it. */
.initialPlayBigButton.initialized.mobile svg {
    width: var(--icon-big-width);
    height: var(--icon-big-height);
}

.initialPlayBigButton:hover,
.initialPlayBigButton.initialized:hover {
    background-color: var(--accent-color);
}

/* Just moved from the centre: not really hovered (see ignoreStaleHover). */
.initialPlayBigButton.initialized.staleHover:hover {
    background-color: var(--secondary-color);
}

.spinner {
    display: var(--loading-indicator, flex);
    align-items: center;
    justify-content: center;
}

.resolutionMenuButton {
    display: var(--resolution-selector, flex);
    align-items: center;
    justify-content: center;
}

.playlistButton {
    display: var(--playlist, flex);
}

.audioMenuButton {
    display: none;
    align-items: center;
    justify-content: center;
    color: var(--primary-color);
}

.initialplayPauseButton.showPlayButton {
    display: flex;
    align-items: center;
    justify-content: center;
}

/* Mobile hide on hover status */
.mobile .initialPlayBigButton:hover,
.mobile #decreaseTimeBtn:hover,
.mobile #increaseTimeBtn:hover,
.mobile .playbackRateButtonInitial:hover,
.mobile .ccButton:hover,
.mobile .pipButton:hover,
.mobile .fullScreenButton:hover,
.mobile .volumeButton:hover,
.mobile .default-button:hover,
.mobile #audioMenuButton:hover,
.mobile .resolutionMenuButton:hover {
    background-color: transparent !important;
}

#decreaseTimeBtn {
    display: var(--backward-skip-button, flex);
    align-items: center;
    justify-content: center;
}

.playlistNextButton,
.playlistPrevButton,
.playlistButton {
    align-items: center;
    justify-content: center;
    color: var(--primary-color);
    background-color: var(--secondary-color);
}

.playlistPrevButton {
display: var(--previous-episode-button, flex);
}

.playlistNextButton {
display: var(--next-episode-button, flex);
}


#increaseTimeBtn {
    display: var(--forward-skip-button, flex);
    align-items: center;
    justify-content: center;
 }

.parentVolumeDiv.initialized {
    display: var(--volume-control, flex);
    align-items: center;
    justify-content: center;
}

.parentVolumeDiv.initialized.mobile {
    display: var(--volume-control-mobile, flex);
    align-items: center;
    justify-content: center;
}

.playbackRateButtonInitial {
    display: var(--playback-rate-button, flex);
    align-items: center;
    justify-content: center;
}

.playbackRate-menu {
    position: absolute;
    right: 0;
    bottom: 50px;
    padding: 6px;
    background-color: var(--primary-color);
    flex-direction: row;
    border-radius: 2px;
}

.ccButton {
    display: none;
}

.audioMenuButtonShow {
    display: var(--audio-track-button, flex);
}

.ccButtonLength {
    display: var(--cc-button, flex);
    align-items: center !important;
justify-content: center !important;

}

.ccButton.disabled {
    display: none;
}

.pip-firefox {
    display: none;
}


.pipButton {
    display: var(--pip-button, flex);
    align-items: center;
    justify-content: center;
}

.fullScreenButton {
    display: var(--full-screen-button, flex);
    align-items: center;
    justify-content: center;
}

.timeDisplay {
    display: var(--time-display, flex);
    align-items: center;
    justify-content: center;
}

.thumbnailSeeking {
   position: absolute;
   /* Above the centre play button (inline z-index 1500, set in player.ts) and the
      cart button (1600), so the seek preview is never painted over. Still below
      the post-play overlay (2000) and the loading spinner (9999). */
   z-index: 1700;
   bottom: calc(20px + var(--seekbar-bottom, 2.5rem));
   border-color: var(--primary-color);
   border-radius: 3px;
   border-style: solid;
   border-width: 2px 2px 20px 2px; /* bottom border creates the white bar under the frame */
   display: none;
   opacity: 0;
   cursor: pointer;
}

.seekbarPin {
    display: none;
    position: fixed; /* fixed so rect.left + x maps directly to viewport coords */
    width: 2px;
    height: 4px;
    background-color: var(--accent-color);
    border-radius: 1px;
    pointer-events: none;
    z-index: 100;
    /* JS sets left, top, and transform on every mousemove */
}

.thumbnailSeeking.noThumbnail {
   border-color: transparent;
   border-width: 0;
   padding: 0;
   background: none;
   position: absolute;
   /* JS sets left + transform on every mousemove — do not set them here */
   white-space: nowrap;
}

/* Hide chapter text inside the timestamp pill — it has no context without a thumbnail frame */
.thumbnailSeeking.noThumbnail .thumbnailChapterDisplay {
    display: none;
}

.thumbnailSeeking.chapters.noThumbnail {
   border-width: 4px;
   bottom: 100px;
}

.thumbnailSeeking.show {
   opacity: 1;
   display: flex;
}

.thumbnailSeeking.chapters.lg.noThumbnail.show .thumbnailChapterDisplay.multi-line {
    bottom: -45px;
}

.thumbnailSeeking.chapters.sm.noThumbnail.show .thumbnailChapterDisplay.multi-line {
    bottom: 25px;
    min-width: auto;
    padding: 2px;
}

.thumbnailSeeking.chapters.md.noThumbnail.show .thumbnailChapterDisplay.multi-line {
    bottom: 25px;
    min-width: auto;
    padding: 4px;
}

.thumbnailSeeking.lg.noThumbnail.show .thumbnailTimeDisplay,
.thumbnailSeeking.md.noThumbnail.show .thumbnailTimeDisplay,
.thumbnailSeeking.sm.noThumbnail.show .thumbnailTimeDisplay {
    padding: 5px 10px;
}


.thumbnailSeeking.show.lg,
.thumbnailSeeking.md.show {
    bottom: calc(30px + var(--seekbar-bottom, 2.5rem));
}

.thumbnailSeeking.show.lg.chapters {
    bottom: calc(60px + var(--seekbar-bottom, 2.5rem));
}

.thumbnailSeeking.show.lg.chapters.noThumbnail {
    bottom: calc(60px + var(--seekbar-bottom, 2.5rem));
}

.thumbnailSeeking.show.sm.chapters.noThumbnail {
    bottom: calc(5px + var(--seekbar-bottom, 2.5rem));
}

.thumbnailSeeking.show.md.chapters.noThumbnail {
    bottom: calc(20px + var(--seekbar-bottom, 2.5rem));
}

.thumbnailSeeking.sm.show {
    bottom: calc(10px + var(--seekbar-bottom, 2.5rem));
}

.thumbnailSeeking.chapters {
   border-width: 2px 2px 20px 2px;
   bottom: calc(60px + var(--seekbar-bottom, 2.5rem));
}

.thumbnailTimeDisplay {
   font-size: 13px;
   text-align: center;
   position: absolute;
   left: 0;
   width: 100%;
   transform: translateX(0);
   bottom: -18px; /* Adjust as needed */
   color: grey;
   z-index: 9;
}

/* noThumbnail / spritesheet-fail state — pill is the timestamp’s background */
.thumbnailSeeking.noThumbnail .thumbnailTimeDisplay {
   position: static;
   width: auto;
   left: auto;
   transform: none;
   bottom: auto;
   color: #fff;
   font-size: 13px;
   font-weight: 600;
   text-align: center;
   background-color: rgba(0, 0, 0, 0.55);
   padding: 5px 10px;
   border-radius: 4px;
}

.thumbnailChapterDisplay {
    position: absolute;
    bottom: -56px; /* Adjust bottom position to ensure no contact with thumbnailSeeking */
    left: 50%;
    transform: translateX(-50%); /* Center horizontally */
    max-width: var(--thumbnail-max-width); /* Set max-width */
    color: #FFF;
    border-radius: var(--border-radius);
    font-size: 13px;
    text-align: center;
    overflow: hidden; /* Hide overflow text */
    text-overflow: ellipsis; /* Add ellipsis for overflow text */
}

.thumbnailChapterDisplay.noThumbnail {
    position: absolute;
    bottom: -41px;
}

.thumbnailChapterDisplay.single-line {
    white-space: nowrap; /* Prevent text wrapping */
    text-overflow: ellipsis; /* Add ellipsis for overflow text */
}

.thumbnailChapterDisplay.multi-line {
    display: -webkit-box; /* Use a flexbox for multi-line truncation */
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2; /* Clamp to two lines */
    line-clamp: 2; /* Fallback for non-WebKit browsers */
    max-height: calc(3.2em * 2); /* Adjust height to show up to two lines */
    min-width: 157.59px;
}

.thumbnailSeeking.chapters.md.show .thumbnailChapterDisplay.multi-line {
    min-width: 157.59px;
    font-size: 14px;
    bottom: -57px;
    color: var(--primary-color);
}

.thumbnailSeeking.chapters.sm.show .thumbnailTimeDisplay {
    font-size: 10px;
    bottom: -16px;
}

.thumbnailSeeking.chapters.md.show .thumbnailTimeDisplay {
    font-size: 12px;
    bottom: -16px;
}


.thumbnailSeeking.chapters.sm.show .thumbnailChapterDisplay.multi-line {
    min-width: 157.59px;
    font-size: 12px;
    bottom: -40px;
    color: var(--primary-color);
}

.thumbnailSeeking.chapters.sm.show {
    bottom: calc(1.5rem + var(--seekbar-bottom, 2.5rem));
}

.thumbnailSeeking.chapters.md.show {
    bottom: calc(3.8rem + var(--seekbar-bottom, 2.5rem));
}

.chapter-mark {
    position: absolute;
    height: 100%;
    width: 2px;
    cursor: pointer;
}

.chapter-tooltip {
    display: none;
    position: absolute;
    background-color: black;
    color: white;
    padding: 2px 5px;
    border-radius: 3px;
    white-space: nowrap;
    transform: translateX(-50%);
}

.chapter-mark:hover .chapter-tooltip {
  display: block;
}

.playlistPrevButton.playlistButtonHidden,
.playlistNextButton.playlistButtonHidden {
  display: none !important;
}

.playlistPrevButton.playlistButtonHidden,
.playlistNextButton.playlistButtonHidden {
  display: none !important;
}
.playlist-panel {
  position: absolute;
  bottom: 60px;
  right: 60px; /* offset from button to avoid hover overlap */
  width: 300px;
  overflow-y: auto;
  background: var(--primary-color);
  border: 1px solid #aaa;
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(0,0,0,0.2);
  z-index: 1000;
  padding: 10px;
  display: flex;
  flex-direction: column;
  /* Smooth open/close */
  opacity: 0;
  transform: translateY(8px);
  transition: opacity 0.2s ease, transform 0.2s ease;
  /* Prevent interaction while hidden */
  pointer-events: none;
}

.playlist-panel.open {
  opacity: 1;
  transform: translateY(0);
  pointer-events: auto;
}

.playlist-panel.closing {
  opacity: 0;
  transform: translateY(8px);
  pointer-events: none;
}

.playlist-item {
  display: flex;
  gap: 10px;
  margin-bottom: 8px;
  cursor: pointer;
  padding: 8px;
  border-radius: 6px;
  color: #555;
  border: 2px solid transparent; /* 🧩 Always reserve space for border */
  transition: background 0.2s ease, border 0.2s ease, color 0.2s ease;
}

.playlist-item:hover {
  background: var(--primary-color);
  border: 2px solid var(--accent-color);
}

.playlist-item.selected,
.playlist-item.selected:hover {
  background: var(--accent-color);
  color: var(--primary-color);
}

.thumb {
  width: 80px;
  height: 50px;
  background-size: cover;
  background-position: center;
  border-radius: 4px;
  flex-shrink: 0;
}


.info {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.playlist-title {
  font-weight: bold;
  font-size: 14px;
  margin-bottom: 4px;
  text-align: left;
}

.desc {
  font-size: 0.85em;
  text-align: left;
  word-break: break-word;
  line-height: 1.4;
  /* Two lines at most, so long descriptions don't stretch the card. */
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin-bottom: 4px;
  opacity: 0.8;
}

.playlist-item-duration {
    font-size: 12px;
    text-align: left;          
  word-break: break-word;    
  line-height: 1.4;         
}

.bottomRightContainer.mobile.initialized .playlist-panel {
z-index: 1600;
right: 0px;
bottom: 46px;
}

.controlsContainer.hasPlaylist .showPlayButton.initialized:not(.mobile) {
    left: 50px;
}

.controlsContainer.hasPlaylist .showPlayButton.initialized:not(.mobile).playlistPrevButtonDisabledByCSS {
    left: 20px;
}


.controlsContainer.hasPlaylist .leftControls {
    left: 20px;
}

.controlsContainer.hasPlaylist .leftControls .playlistNextButton {
    margin-left: 30px;
}

.controlsContainer.hasPlaylist #nextButtonMd {
    margin-left: 40px;
}

.controlsContainer.hasPlaylist .showPlayButton.initialized:not(.mobile) .playlistPrevButtonDisabledByCSS {
    left: 20px;
    
}

.forwardRewindControlsWrapper.playlistPrevButtonDisabledByCSS,
.forwardRewindControlsWrapper.playlistNextButtonDisabledByCSS {

}

.forwardRewindControlsWrapper.playlistNextButtonDisabledByCSS .playlistButtonVisible {
    margin-right: 30px;
}

.forwardRewindControlsWrapper.playlistPrevButtonDisabledByCSS .playlistButtonVisible {
    margin-right: 0px !important;
}

.controlsContainer.hasPlaylist .leftControls .playlistNextButton {
    margin-left: 30px;
}

.forwardRewindControlsWrapper.playlistPrevButtonDisabledByCSS.playlistNextButtonDisabledByCSS {
    margin-right: 0px;
    margin-left: 30px;
}

.mobileControls.nextButtonDisabledMobile,
.mobileControls.forwardSkipButtonHidden {
    left: -24px;
}

.mobileControls.prevButtonDisabledMobile,
.mobileControls.rewindBackButtonHidden {
    left: 24px;
}

.mobileControls.forwardSkipButtonHidden.rewindBackButtonHidden.nextButtonDisabledMobile {
    left: -24px;
    bottom: 84px;
}

.mobileControls.nextButtonDisabledMobile.prevButtonDisabledMobile {
    left: 0px;
}

// shoppable content

// .hotspot {
//   position: absolute;
//   width: 32px;
//   height: 32px;
//   background: transparent;
//   border-radius: 50%;
//   z-index: 1000;
//   display: flex;
//   align-items: center;
//   justify-content: center;
//   cursor: pointer;
// }

// .hotspot .hotspot-dot {
//   position: relative;
//   width: 12px;
//   height: 12px;
//   background-color: var(--accent-color);
//   border-radius: 50%;
//   z-index: 2;
//   box-shadow: 0 0 0 2px #fff;
// }

// /* Pulsating rings */
// .hotspot .hotspot-dot::before,
// .hotspot .hotspot-dot::after {
//   content: '';
//   position: absolute;
//   left: 50%;
//   top: 50%;
//   width: 16px;  /* starts outside the 12px dot */
//   height: 16px;
//   border: 2px solid var(--accent-color);
//   border-radius: 50%;
//   transform: translate(-50%, -50%) scale(1);
//   animation: pulse-ring 3.4s infinite ease-out;
//   z-index: 1;
// }

// @keyframes pulse-ring {
//   0% {
//     transform: translate(-50%, -50%) scale(1);
//     opacity: 0.7;
//   }
//   100% {
//     transform: translate(-50%, -50%) scale(2);
//     opacity: 0;
//   }
// }

.hotspot {
  position: absolute;
  width: 32px;
  height: 32px;
  background: transparent;
  border-radius: 50%;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.hotspot .hotspot-dot {
  position: relative;
  width: 12px;
  height: 12px;
  background-color: var(--accent-color);
  border-radius: 50%;
  z-index: 2;
  box-shadow: 0 0 0 2px #fff;
}

/* Pulsating rings */
.hotspot .hotspot-dot::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: 16px;
  height: 16px;
  border: 2px solid var(--primary-color);
  border-radius: 50%;
  transform: translate(-50%, -50%) scale(1);
  transform-origin: center;
  animation: pulse-ring 1s infinite ease-out;
  will-change: transform, opacity;
  z-index: 1;
  opacity: 0.6;
}
.hotspot:hover .hotspot-dot::after,
.hotspot:focus .hotspot-dot::after,
.hotspot .hotspot-dot:hover::after,
.hotspot .hotspot-dot:focus::after {
  animation-play-state: paused;
}

@keyframes pulse-ring {
  0% {
    transform: translate(-50%, -50%) scale(1);
    opacity: 0.6;
  }
  100% {
    transform: translate(-50%, -50%) scale(1.4); /* ends around 33.6px */
    opacity: 0;
  }
}

.hotspot-tooltip {
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.2s;
  z-index: 1300;
  position: absolute;
  background: #222;
  color: #fff;
  padding: 8px 14px;
  border-radius: 6px;
  font-size: 0.97em;
  white-space: nowrap;
  box-shadow: 0 2px 8px rgba(0,0,0,0.18);
}
  
.hotspot:focus .hotspot-tooltip {
  opacity: 1;
}

.cartProduct {
  position: relative;
}

@keyframes cart-dance {
  0% { transform: scale(1) rotate(0deg); }
  20% { transform: scale(1.2) rotate(-10deg); }
  40% { transform: scale(0.9) rotate(10deg); }
  60% { transform: scale(1.1) rotate(-8deg); }
  80% { transform: scale(1.05) rotate(8deg); }
  100% { transform: scale(1) rotate(0deg); }
}
.cart-dance {
  animation: cart-dance 0.5s cubic-bezier(.4,2,.6,1);
}

.post-play-overlay {
  position: absolute;
  top: 0; left: 0; width: 100%; height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2000;
  backdrop-filter: blur(8px);
  background: rgba(0,0,0,0.35);
}
.post-play-products-row {
  display: flex;
  flex-direction: row;
  gap: 32px;
  align-items: center;
  justify-content: center;
}
.post-play-overlay .cartProduct {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: #fff;
  border-radius: 12px;
  padding: 16px;
  box-shadow: 0 2px 12px rgba(0,0,0,0.10);
  min-width: 120px;
  max-width: 180px;
  cursor: pointer;
}
.post-play-overlay button {
  margin-top: 32px;
  padding: 12px 32px;
  font-size: 1.1em;
  border-radius: 8px;
  border: none;
  background: var(--primary-color, #ff4081);
  color: #fff;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0,0,0,0.10);
  transition: background 0.2s;
}
.post-play-overlay button:hover {
  background: #e73370;
}

.cartSidebarOpen-progress-bar.progressBar.initialized:not(.bottomRightDivMedium) {
  width: calc(100% - var(--shoppable-sidebar-width) - 40px) !important;
}



.bottomRightContainer.initialized.cartSidebarOpen-bottom-right-div {
  right: calc(var(--shoppable-sidebar-width) + 20px) !important;
}

.bottomRightContainer.initialized.cartSidebarOpen-bottom-right-div.mobile,
.bottomRightContainer.initialized.cartSidebarOpen-bottom-right-div.medium {
    right: 10px !important;
}

.progressBar.mobile.initialized.cartSidebarOpen-progress-bar {
    width: 100% !important;
}

.cartSidebarProducts {
flex:1;
overflow-y:auto;
padding:0 16px;
}

.cartSidebarProducts.mobile {
padding: 0 !important;
}

.cartProduct {
display:flex;
padding: 10px;
cursor:pointer;
align-items:center;
justify-content:center;
position: relative;
}

.cartProduct .cartSidebarProducts.mobile {
margin-bottom: 6px;
}

.mobileControlsButtonsBlock .decreaseTimeBtn.forwardSkipButtonHidden {
    margin-right: 70px !important;
}

.mobileControlsButtonsBlock .increaseTimeBtn.rewindBackButtonHidden {
    margin-left: 70px !important;
}

.product-hover-overlay.post-play {
  border-radius: 8px 8px 0px 0px;
  padding: 10px;
  inset:0;
}
  .product-hover-overlay {
  border-radius: 8px;
  padding: 10px;
  inset:10px;
}
`;

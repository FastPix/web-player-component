import { documentObject } from "./CustomElements";

/**
 * Settings-menu themes, chosen with the `menu-theme` attribute:
 *   - "classic" (default): solid panel in --primary-color.
 *   - "glass": translucent dark panel with a header (icon, title, close),
 *     tinted selection, check mark and, for quality, "More qualities".
 * Both use --accent-color and --primary-color.
 */
const MENU_THEMES = ["classic", "glass"] as const;

function applyMenuTheme(context: any) {
  const wrapper = context?.wrapper as HTMLElement | undefined;
  if (!wrapper) return;
  const theme = (context.getAttribute?.("menu-theme") || "")
    .toString()
    .trim()
    .toLowerCase();
  wrapper.classList.toggle("menuThemeGlass", theme === "glass");
}

/**
 * Header row for a settings menu. Hidden by CSS in the classic theme.
 * Clicks stop here: the audio menu sits inside its toggle button.
 */
function createMenuHeader(
  title: string,
  icon: string,
  onClose: () => void
): HTMLElement {
  const header = documentObject.createElement("div");
  header.className = "menuHeader";
  header.addEventListener("click", (event) => event.stopPropagation());

  const iconEl = documentObject.createElement("span");
  iconEl.className = "menuHeaderIcon";
  iconEl.innerHTML = icon;

  const titleEl = documentObject.createElement("span");
  titleEl.className = "menuHeaderTitle";
  titleEl.textContent = title;

  const close = documentObject.createElement("button");
  close.className = "menuHeaderClose";
  close.type = "button";
  close.setAttribute("aria-label", `Close ${title.toLowerCase()} menu`);
  close.innerHTML = `<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
  close.addEventListener("click", (event) => {
    event.stopPropagation();
    onClose();
  });

  header.append(iconEl, titleEl, close);
  return header;
}

export { MENU_THEMES, applyMenuTheme, createMenuHeader };

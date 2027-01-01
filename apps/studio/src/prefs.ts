import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { preferences, preferencesFrom, systemIsDark } from "./preferences.ts";
import { getSetting } from "./settings.ts";
import { DARK_QUERY } from "./settings/shownTheme.ts";
import { allBlockStyles, findEditorTheme, type BlockBase } from "./settings/themes.ts";

export type Theme = "system" | "light" | "dark";
export const isTheme = (v: unknown): v is Theme => v === "system" || v === "light" || v === "dark";
/** "auto" follows the editor theme; anything else is a block style's id. */
export type BlockColors = "auto" | "dark" | "colorful" | (string & {});

export interface Prefs {
  theme: Theme;
  blocks: BlockColors;
  /** Undefined until the studio has run once: the system's preference applies meanwhile. */
  motion: "reduce" | "full" | undefined;
}

// A theme picked over in the Color Theme list shows before it's chosen; nothing is saved.
const preview: { dark?: boolean; base?: BlockBase } = {};

export function setPreviewScheme(dark: boolean | undefined, base: BlockBase | undefined) {
  preview.dark = dark;
  preview.base = base;
}

/** The Blockly theme a block style is drawn with. Every editor theme's own style matches its kind. */
export function resolveBlocks(blocks: BlockColors, dark: boolean): BlockBase {
  if (preview.base) return preview.base;
  const kind = dark ? "dark" : "light";
  const editor = findEditorTheme(
    getSetting(dark ? "appearance.darkTheme" : "appearance.lightTheme"),
    kind,
    getSetting("appearance.customThemes"),
  );
  // High Contrast draws any block style on the mode's own Blockly theme.
  if (editor.highContrast) return dark ? "dark" : "colorful";
  if (blocks === "dark" || blocks === "colorful") return blocks as BlockBase;
  if (blocks !== "auto") {
    const style = allBlockStyles(getSetting("appearance.customBlockStyles")).find(
      (s) => s.id === blocks,
    );
    if (style) return style.base;
  }
  return dark ? "dark" : "colorful";
}

/** The Blockly theme the canvas is drawn with now. */
export function shownBlockBase(): BlockBase {
  const blocks = getSetting("appearance.blockColors");
  if (typeof window === "undefined") return resolveBlocks(blocks, true);
  return resolveBlocks(blocks, isDark(getSetting("appearance.theme")));
}

function read({ colorScheme, blocks, motion }: typeof preferences): Prefs {
  const moves = motion.get().value;
  return {
    theme: colorScheme.get().value,
    blocks: blocks.get().value,
    motion: moves === "system" ? undefined : moves,
  };
}

export const readPrefs = createIsomorphicFn()
  .server(() => read(preferencesFrom(getRequestHeader("cookie"))))
  .client(() => read(preferences));

export function applyBlockTheme(blocks: BlockColors, theme: Theme) {
  const root = document.documentElement;
  const base = resolveBlocks(blocks, isDark(theme));
  root.dataset.blocks = base;
  root.toggleAttribute("data-blocks-auto", blocks === "auto");
  // The server only needs which Blockly theme to start with.
  preferences.blocks.set(blocks === "auto" ? "auto" : base);
}

export function applyReduceMotion(reduce: boolean) {
  const root = document.documentElement;
  // Always set, so the system preference in shared CSS stops applying.
  const motion = reduce ? "reduce" : "full";
  root.dataset.motion = motion;
  preferences.motion.set(motion);
}

/** For "system", which the server can't know: runs before the page paints. */
export const THEME_SCRIPT = `(function(){var r=document.documentElement,d=matchMedia(${JSON.stringify(DARK_QUERY)}).matches;r.classList.toggle("dark",d);r.classList.toggle("light",!d);if(r.hasAttribute("data-blocks-auto"))r.dataset.blocks=d?"dark":"colorful"})()`;

/** Where the generated theme CSS is kept, so it's in place before the page paints. */
export const THEME_CSS_KEY = "sprocket:theme-css";
export const THEME_STYLE_ID = "sp-theme";

export const THEME_CSS_SCRIPT = `(function(){try{var c=localStorage.getItem(${JSON.stringify(THEME_CSS_KEY)});if(!c)return;var s=document.createElement("style");s.id=${JSON.stringify(THEME_STYLE_ID)};s.textContent=c;document.head.appendChild(s)}catch(e){}})()`;

export function isDark(theme: Theme) {
  if (preview.dark !== undefined) return preview.dark;
  return theme === "dark" || (theme === "system" && systemIsDark());
}

export function applyTheme(theme: Theme) {
  const dark = isDark(theme);
  document.documentElement.classList.toggle("dark", dark);
  // Error pages without the stylesheet follow the system unless one of these is set.
  document.documentElement.classList.toggle("light", !dark);
  preferences.colorScheme.set(theme);
}

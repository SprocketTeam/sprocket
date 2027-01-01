import type { ThemeContribution } from "@sprocket/lang";
import { useSyncExternalStore } from "react";
import { PALETTES } from "./blocks/palette.ts";
import {
  applyTheme,
  isDark,
  readPrefs,
  setPreviewScheme,
  THEME_CSS_KEY,
  THEME_STYLE_ID,
  type Theme,
} from "./prefs.ts";
import { onSystemScheme, systemIsDark } from "./preferences.ts";
import {
  getSetting,
  getSettings,
  onSettingsChange,
  ownSetting,
  setSetting,
  setSettings,
  useSetting,
} from "./settings.ts";
import {
  allBlockStyles,
  allEditorThemes,
  findBlockStyle,
  findEditorTheme,
  highContrastBlocks,
  highContrastThemes,
  themeCss,
  type BlockStyle,
  type CustomBlockStyle,
  type CustomEditorTheme,
  type EditorTheme,
  type ThemeKind,
} from "./settings/themes.ts";
import { DEFAULTS, SETTINGS as SETTING_DEFS, type SettingValues } from "./settings/schema.ts";
import { shownHighContrast, shownKind, type ThemeValues } from "./settings/shownTheme.ts";
import { isRecord } from "./isRecord.ts";
import { fadeChange } from "./motion.ts";
import { emit } from "./listeners.ts";

const listeners = new Set<() => void>();
const notify = () => {
  emit(listeners);
};

let theme: Theme = typeof window === "undefined" ? "system" : getSetting("appearance.theme");

export interface ThemePreview {
  editor?: EditorTheme;
  blocks?: BlockStyle;
  /** The extension theme that `editor` was made from. */
  contributed?: ThemeContribution;
}

let preview: ThemePreview | null = null;

export interface ThemeSlot {
  editor: EditorTheme;
  blocks: BlockStyle;
}

export interface ThemeState {
  mode: Theme;
  /** What each mode shows, previews included. */
  light: ThemeSlot;
  dark: ThemeSlot;
  /** What's saved, without previews. */
  chosen: { light: EditorTheme; dark: EditorTheme; blocks: string };
  editorThemes: EditorTheme[];
  blockStyles: BlockStyle[];
}

let cached: { settings: unknown; preview: ThemePreview | null; state: ThemeState } | null = null;

export function getThemeState(): ThemeState {
  const settings = getSettings();
  if (cached?.settings === settings && cached.preview === preview) return cached.state;
  const customThemes = settings["appearance.customThemes"];
  const customBlocks = settings["appearance.customBlockStyles"];
  const blocksId = settings["appearance.blockColors"];
  const chosen = {
    light: findEditorTheme(settings["appearance.lightTheme"], "light", customThemes),
    dark: findEditorTheme(settings["appearance.darkTheme"], "dark", customThemes),
    blocks: blocksId,
  };
  const slot = (kind: ThemeKind): ThemeSlot => {
    const editor = preview?.editor?.kind === kind ? preview.editor : chosen[kind];
    const blocks = preview?.blocks
      ? editor.highContrast
        ? highContrastBlocks(preview.blocks, kind)
        : preview.blocks
      : findBlockStyle(blocksId, editor, customBlocks);
    return { editor, blocks };
  };
  const state: ThemeState = {
    mode: settings["appearance.theme"],
    light: slot("light"),
    dark: slot("dark"),
    chosen,
    editorThemes: allEditorThemes(customThemes),
    blockStyles: allBlockStyles(customBlocks),
  };
  cached = { settings, preview, state };
  return state;
}

/** The theme and block style on screen right now. */
export function shownTheme(): ThemeSlot {
  const state = getThemeState();
  return isDark(theme) ? state.dark : state.light;
}

let appliedPalette = "";
// extensions/themes.ts imports this module, so it hands its part over instead of being imported.
let reapplyExtensionBlocks = () => {};
export const onBlockStylesChange = (reapply: () => void) => void (reapplyExtensionBlocks = reapply);

// The two Blockly themes are drawn from PALETTES, so a block style fills them in place.
function applyBlockStyles(state: ThemeState) {
  const shown = isDark(theme) ? state.dark : state.light;
  const other = shown === state.dark ? state.light : state.dark;
  const key = JSON.stringify([other.blocks, shown.blocks]);
  if (key === appliedPalette) return;
  appliedPalette = key;
  for (const style of [other.blocks, shown.blocks]) {
    const palette = PALETTES[style.base];
    palette.categories = style.categories;
    palette.literal = { ...style.literal };
    palette.style = style;
    palette.slot = style.slot === "edge" ? (c) => style.categories[c].tertiary : () => style.slot;
  }
  queueMicrotask(() => reapplyExtensionBlocks());
  // Loaded late: it imports this module.
  void import("./blocks/preview.ts").then((m) => m.forgetPreviews());
}

function writeCss(state: ThemeState) {
  // Each mode gets your own accent; a High Contrast theme leaves it out.
  const css = themeCss(state.light, state.dark, ownSetting("appearance.accent"));
  let style = document.getElementById(THEME_STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = THEME_STYLE_ID;
    document.head.append(style);
  }
  if (style.textContent !== css) style.textContent = css;
  if (preview) return;
  try {
    if (localStorage.getItem(THEME_CSS_KEY) !== css) localStorage.setItem(THEME_CSS_KEY, css);
  } catch {
    // Without storage it's applied after load instead.
  }
}

let syncing = false;

function applyAll() {
  const state = getThemeState();
  setPreviewScheme(
    preview?.editor ? preview.editor.kind === "dark" : undefined,
    preview?.blocks?.base,
  );
  applyTheme(theme);
  writeCss(state);
  applyBlockStyles(state);
  // The store picks the Blockly theme from prefs; a preview doesn't change any setting.
  if (!syncing) {
    syncing = true;
    void import("./project/store.ts").then((m) => {
      syncing = false;
      m.store.syncSettings();
    });
  }
}

if (typeof window !== "undefined") {
  // The cookie the server renders with can be missing or stale; settings are the source of truth.
  if (readPrefs().theme !== theme) applyTheme(theme);
  applyAll();
  onSystemScheme(() => {
    if (theme !== "system") return;
    applyAll();
    notify();
  });
  const THEME_SETTINGS = [
    "appearance.theme",
    "appearance.lightTheme",
    "appearance.darkTheme",
    "appearance.blockColors",
    "appearance.accent",
    "appearance.customThemes",
    "appearance.customBlockStyles",
  ] as const;
  let settings = getSettings();
  onSettingsChange(() => {
    const next = getSettings();
    const changed = THEME_SETTINGS.some((id) => next[id] !== settings[id]);
    settings = next;
    if (!changed) return;
    theme = next["appearance.theme"];
    applyAll();
    notify();
  });
}

export const getTheme = () => theme;

export function setTheme(value: Theme) {
  if (value === getSetting("appearance.theme")) return;
  fadeChange(() => setSetting("appearance.theme", value));
}

/** Shows a theme or block style without saving it; `null` goes back to what's chosen. */
export function previewThemes(next: ThemePreview | null) {
  if (next && !next.editor && !next.blocks) next = null;
  if (JSON.stringify(next) === JSON.stringify(preview)) return;
  preview = next;
  applyAll();
  notify();
}

export const getThemePreview = () => preview;

/** Makes a theme the one for its kind, and shows it if the other kind is showing. */
export function chooseEditorTheme(chosen: EditorTheme) {
  previewThemes(null);
  const patch =
    chosen.kind === "dark"
      ? { "appearance.darkTheme": chosen.id }
      : { "appearance.lightTheme": chosen.id };
  const showing = isDark(theme) ? "dark" : "light";
  setSettings(chosen.kind === showing ? patch : { ...patch, "appearance.theme": chosen.kind });
}

/** Sets a mode's theme without changing which mode shows. */
export function setModeTheme(kind: ThemeKind, id: string) {
  previewThemes(null);
  setSetting(kind === "dark" ? "appearance.darkTheme" : "appearance.lightTheme", id);
}

const themeValues = (): ThemeValues => ({
  "appearance.theme": getSetting("appearance.theme"),
  "appearance.lightTheme": getSetting("appearance.lightTheme"),
  "appearance.darkTheme": getSetting("appearance.darkTheme"),
  "appearance.customThemes": getSetting("appearance.customThemes"),
});

/** The mode the saved settings show, previews aside. */
export const savedKind = (): ThemeKind => shownKind(getSetting("appearance.theme"), systemIsDark());

/** High Contrast is the theme itself: on when the saved theme of the mode on screen is one. */
export const isHighContrast = () => shownHighContrast(themeValues(), systemIsDark());

export function setHighContrast(on: boolean) {
  previewThemes(null);
  const patch = highContrastThemes(getThemeState().chosen, on);
  fadeChange(() => setSettings(patch));
}

export function useHighContrast(): boolean {
  return useSyncExternalStore(subscribeAll, isHighContrast, () => false);
}

export function useSavedKind(): ThemeKind {
  return useSyncExternalStore(subscribeAll, savedKind, () => "dark");
}

export function chooseBlockStyle(id: string) {
  previewThemes(null);
  setSetting("appearance.blockColors", id);
}

export function saveCustomTheme(custom: CustomEditorTheme) {
  const list = getSetting("appearance.customThemes");
  const index = list.findIndex((t) => t.id === custom.id);
  setSetting(
    "appearance.customThemes",
    index === -1 ? [...list, custom] : list.map((t, i) => (i === index ? custom : t)),
  );
}

export function deleteCustomTheme(id: string) {
  const patch: Parameters<typeof setSettings>[0] = {
    "appearance.customThemes": getSetting("appearance.customThemes").filter((t) => t.id !== id),
  };
  if (getSetting("appearance.lightTheme") === id) patch["appearance.lightTheme"] = "light";
  if (getSetting("appearance.darkTheme") === id) patch["appearance.darkTheme"] = "dark";
  setSettings(patch);
}

export function saveCustomBlockStyle(custom: CustomBlockStyle) {
  const list = getSetting("appearance.customBlockStyles");
  const index = list.findIndex((s) => s.id === custom.id);
  setSetting(
    "appearance.customBlockStyles",
    index === -1 ? [...list, custom] : list.map((s, i) => (i === index ? custom : s)),
  );
}

export function deleteCustomBlockStyle(id: string) {
  const patch: Parameters<typeof setSettings>[0] = {
    "appearance.customBlockStyles": getSetting("appearance.customBlockStyles").filter(
      (s) => s.id !== id,
    ),
  };
  if (getSetting("appearance.blockColors") === id) patch["appearance.blockColors"] = "auto";
  setSettings(patch);
}

/** Hears previews too. */
export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function subscribeAll(listener: () => void) {
  const stop = onSettingsChange(listener);
  listeners.add(listener);
  return () => {
    stop();
    listeners.delete(listener);
  };
}

export function useThemeState(): ThemeState {
  return useSyncExternalStore(subscribeAll, getThemeState, getThemeState);
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    subscribe,
    () => theme,
    () => "system",
  );
}

export function useColorScheme(): "light" | "dark" {
  return useSyncExternalStore(
    subscribe,
    () => (document.documentElement.classList.contains("dark") ? "dark" : "light"),
    () => "dark",
  );
}

/** A part with its own Auto, Light or Dark setting: Auto follows the studio. */
export function useSchemeOf(id: "appearance.scene" | "paint.checker"): "light" | "dark" {
  const chosen = useSetting(id);
  const scheme = useColorScheme();
  return chosen === "auto" ? scheme : chosen;
}

// Settings shows the mode, both color themes, block colors, and the scene and preview schemes as one Theme.
const THEME_PARTS = {
  mode: "appearance.theme",
  light: "appearance.lightTheme",
  dark: "appearance.darkTheme",
  blocks: "appearance.blockColors",
  scene: "appearance.scene",
  preview: "paint.checker",
} as const;

export type ThemeSetting = { [K in keyof typeof THEME_PARTS]: string };

export const THEME_DEFAULTS = Object.fromEntries(
  Object.entries(THEME_PARTS).map(([part, id]) => [part, DEFAULTS[id]]),
) as ThemeSetting;

export function useThemeSetting(): ThemeSetting {
  return {
    mode: useSetting("appearance.theme"),
    light: useSetting("appearance.lightTheme"),
    dark: useSetting("appearance.darkTheme"),
    blocks: useSetting("appearance.blockColors"),
    scene: useSetting("appearance.scene"),
    preview: useSetting("paint.checker"),
  };
}

export function setThemeSetting(value: unknown) {
  if (!isRecord(value)) return;
  const patch: Record<string, unknown> = {};
  for (const [part, id] of Object.entries(THEME_PARTS)) {
    const next = value[part];
    if (next !== undefined && next !== getSetting(id) && SETTING_DEFS[id].check(next))
      patch[id] = next;
  }
  if (!Object.keys(patch).length) return;
  const save = () => setSettings(patch as Partial<SettingValues>);
  if ("appearance.theme" in patch || "appearance.blockColors" in patch) fadeChange(save);
  else save();
}

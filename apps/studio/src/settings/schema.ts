// Pure: no DOM, no storage. Everything an exported file or old storage can contain is checked here.

import {
  parseFeatures,
  parseWorkspaceLayout,
  type WorkspaceFeatures,
  type WorkspaceLayout,
} from "@sprocket/lang";
import {
  ACCENT_IDS,
  isCustomBlockStyles,
  isCustomEditorThemes,
  isThemeId,
  type AccentId,
  type CustomBlockStyle,
  type CustomEditorTheme,
} from "./themes.ts";
import { isRecord } from "../isRecord.ts";

export type SectionId =
  | "general"
  | "theme"
  | "workspaces"
  | "keybindings"
  | "danger"
  | (string & {});

type Check<T> = (value: unknown) => value is T;

const isSnapStep: Check<number> = (v): v is number => typeof v === "number" && v >= 1 && v <= 1000;

const isBoolean: Check<boolean> = (v): v is boolean => typeof v === "boolean";
export const AUTO_SAVE_MODES = ["off", "delay", "30s", "1m", "5m"] as const;
export type AutoSaveMode = (typeof AUTO_SAVE_MODES)[number];

/** How long after the last change (delay) or between saves (the rest), in milliseconds. */
export const AUTO_SAVE_MS: Record<Exclude<AutoSaveMode, "off">, number> = {
  delay: 1000,
  "30s": 30_000,
  "1m": 60_000,
  "5m": 300_000,
};

const oneOf =
  <const T extends string>(...options: T[]): Check<T> =>
  (v): v is T =>
    typeof v === "string" && (options as string[]).includes(v);

interface Definition<T> {
  section: SectionId;
  default: T;
  check: Check<T>;
}

const define = <T>(section: SectionId, value: T, check: Check<T>): Definition<T> => ({
  section,
  default: value,
  check,
});

export interface MinimapSetting {
  blocks: boolean;
  code: boolean;
}

const isMinimap: Check<MinimapSetting> = (v): v is MinimapSetting =>
  isRecord(v) && typeof v.blocks === "boolean" && typeof v.code === "boolean";

export interface PreventZoomSetting {
  doubleTap: boolean;
  inputFocus: boolean;
  pinch: boolean;
}

const isPreventZoom: Check<PreventZoomSetting> = (v): v is PreventZoomSetting =>
  isRecord(v) &&
  typeof v.doubleTap === "boolean" &&
  typeof v.inputFocus === "boolean" &&
  typeof v.pinch === "boolean";

const sameValue = (a: unknown, b: unknown) =>
  a === b || (typeof a === "object" && JSON.stringify(a) === JSON.stringify(b));

export const SETTINGS = {
  "editor.inputButtons": define("general", false, isBoolean),
  "blocks.showIcons": define("general", false, isBoolean),
  "blocks.showValues": define("general", true, isBoolean),
  "blocks.deleteValues": define("general", true, isBoolean),
  "blocks.suggested": define("general", true, isBoolean),
  "blocks.addButton": define("general", "add", oneOf("add", "insert")),
  "blocks.clickMenu": define("general", "mod", oneOf("mod", "alt", "shift", "off")),
  "canvas.backpack": define("general", true, isBoolean),
  "canvas.dropSide": define("general", "right", oneOf("right", "left")),
  "canvas.minimap": define<MinimapSetting>("general", { blocks: false, code: false }, isMinimap),
  "scene.moveArrows": define("general", false, isBoolean),
  "scene.cornersResize": define("general", true, isBoolean),
  "scene.snapGrid": define("general", false, isBoolean),
  "scene.snapNodes": define("general", false, isBoolean),
  "scene.snapStep": define("general", 10, isSnapStep),
  "files.autoSave": define("general", "off", oneOf(...AUTO_SAVE_MODES)),
  "files.unsaved": define("general", "code", oneOf("code", "positions")),
  "files.showHidden": define("general", false, isBoolean),
  "code.spaceBlocks": define("general", true, isBoolean),
  "code.semicolons": define("general", true, isBoolean),
  "code.singleQuotes": define("general", false, isBoolean),
  "code.shortIfs": define("general", "braces", oneOf("braces", "sameLine", "nextLine", "mixed")),
  "files.showBackpack": define("general", true, isBoolean),
  "explorer.lines": define("general", "selected", oneOf("selected", "all", "off")),
  "explorer.showClones": define("general", true, isBoolean),
  "explorer.showLayers": define("general", true, isBoolean),
  "explorer.doubleClick": define("general", "open", oneOf("open", "rename")),
  "editor.enterKey": define("general", "auto", oneOf("auto", "rename", "open")),
  "files.newScripts": define("general", "blocks", oneOf("blocks", "code")),
  "run.onStop": define("general", "ask", oneOf("ask", "keep", "discard")),
  "run.openPreview": define("general", true, isBoolean),
  "run.showFps": define("general", false, isBoolean),
  "run.safetyLimits": define("general", true, isBoolean),
  "files.openImages": define("general", "editor", oneOf("editor", "preview")),
  "files.openAnimations": define("general", "editor", oneOf("editor", "preview")),
  "editor.confirmDelete": define("general", false, isBoolean),
  "editor.showWelcome": define("general", true, isBoolean),
  "editor.keepStudioTabs": define("general", true, isBoolean),
  "editor.splitViews": define("general", false, isBoolean),
  "scene.pickOpens": define("general", "both", oneOf("both", "explorer", "inspector", "none")),
  "scene.showGrid": define("general", true, isBoolean),
  "scene.opaqueHidden": define("general", true, isBoolean),
  "paint.checker": define("general", "auto", oneOf("auto", "light", "dark")),
  "paint.showLayers": define("general", true, isBoolean),
  "notifications.popups": define("general", true, isBoolean),
  "cloud.upload": define("general", "manual", oneOf("auto", "manual")),
  // Whether a new account has been asked how to upload, so it's asked once.
  "cloud.uploadAsked": define("general", false, isBoolean),
  "account.syncSettings": define("account", true, isBoolean),
  "appearance.uiScale": define("theme", "100", oneOf("90", "100", "110", "125", "150")),
  "appearance.titleBar": define("general", true, isBoolean),
  "appearance.activityBar": define("general", true, isBoolean),
  "appearance.statusBar": define("general", true, isBoolean),
  "browser.preventShortcuts": define("general", true, isBoolean),
  "browser.confirmClose": define("general", true, isBoolean),
  "browser.preventZoom": define<PreventZoomSetting>(
    "general",
    { doubleTap: true, inputFocus: true, pinch: false },
    isPreventZoom,
  ),
  "desktop.nativeContextMenus": define("general", true, isBoolean),
  "desktop.nativeSelects": define("general", true, isBoolean),
  "accessibility.reduceMotion": define("general", false, isBoolean),
  "accessibility.forceMotion": define("general", false, isBoolean),
  "accessibility.instantHighlights": define("general", false, isBoolean),
  "appearance.theme": define("theme", "system", oneOf("system", "light", "dark")),
  "appearance.scene": define("theme", "auto", oneOf("auto", "light", "dark")),
  "appearance.accent": define<AccentId>("theme", "multicolor", oneOf(...ACCENT_IDS)),
  "appearance.blockColors": define<string>("theme", "auto", isThemeId),
  "appearance.lightTheme": define<string>("theme", "light", isThemeId),
  "appearance.darkTheme": define<string>("theme", "dark", isThemeId),
  "appearance.customThemes": define<CustomEditorTheme[]>("theme", [], isCustomEditorThemes),
  "appearance.customBlockStyles": define<CustomBlockStyle[]>("theme", [], isCustomBlockStyles),
  // No settings section reads "danger", so a settings file can't turn these on.
  "extensions.allowOutside": define("danger", false, isBoolean),
};

export type SettingId = keyof typeof SETTINGS;

/**
 * What a project may set for whoever opens it. Someone else may have made it, so nothing about
 * privacy, security, accounts, keys, or losing work belongs here.
 */
export const PROJECT_SETTING_IDS = [
  "editor.splitViews",
  "scene.showGrid",
  "scene.snapGrid",
  "scene.snapStep",
  "scene.snapNodes",
  "files.newScripts",
  "files.showHidden",
  "files.openImages",
  "files.openAnimations",
  "explorer.showClones",
  "explorer.showLayers",
  "code.spaceBlocks",
  "code.shortIfs",
  "code.semicolons",
  "code.singleQuotes",
  "run.openPreview",
  "run.showFps",
] as const satisfies readonly SettingId[];

export type ProjectSettingId = (typeof PROJECT_SETTING_IDS)[number];

export const isProjectSetting = (id: string): id is ProjectSettingId =>
  (PROJECT_SETTING_IDS as readonly string[]).includes(id);
export type SettingValues = {
  [K in SettingId]: (typeof SETTINGS)[K] extends Definition<infer T> ? T : never;
};

export const SETTING_IDS = Object.keys(SETTINGS) as SettingId[];

export const DEFAULTS = Object.fromEntries(
  SETTING_IDS.map((id) => [id, SETTINGS[id].default]),
) as SettingValues;

export const settingsIn = (section: SectionId) =>
  SETTING_IDS.filter((id) => SETTINGS[id].section === section);

export function pickSettings(raw: unknown, ids: readonly SettingId[] = SETTING_IDS) {
  const out: Partial<SettingValues> = {};
  if (!isRecord(raw)) return out;
  for (const id of ids) {
    const definition: Definition<unknown> = SETTINGS[id];
    const value = raw[id];
    if (definition.check(value)) (out as Record<string, unknown>)[id] = value;
  }
  return out;
}

export function changedSettings(values: SettingValues): Partial<SettingValues> {
  return Object.fromEntries(
    SETTING_IDS.filter((id) => !sameValue(values[id], DEFAULTS[id])).map((id) => [id, values[id]]),
  ) as Partial<SettingValues>;
}

export const STORED_VERSION = 1;

export interface StoredSettings {
  version: typeof STORED_VERSION;
  values: Partial<SettingValues>;
}

export function readStored(raw: unknown): StoredSettings {
  const values = isRecord(raw) && isRecord(raw.values) ? raw.values : undefined;
  return { version: STORED_VERSION, values: pickSettings(values) };
}

export const FILE_FORMAT = "sprocket-settings";
export const FILE_VERSION = 1;
export const FILE_LIMIT = 5 * 1024 * 1024;

export interface SettingsFile {
  format: typeof FILE_FORMAT;
  version: typeof FILE_VERSION;
  exportedAt?: string;
  sections: Record<string, unknown>;
}

export type ParseResult = { ok: true; file: SettingsFile } | { ok: false; error: string };

export function parseSettingsFile(text: string): ParseResult {
  if (text.length > FILE_LIMIT) return { ok: false, error: "The file is too large." };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "The file isn't valid JSON." };
  }
  return checkSettingsFile(raw);
}

export function checkSettingsFile(raw: unknown): ParseResult {
  if (!isRecord(raw) || raw.format !== FILE_FORMAT)
    return { ok: false, error: "This isn't a Sprocket settings file." };
  const version = raw.version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1)
    return { ok: false, error: "The file has no valid version." };
  if (version > FILE_VERSION)
    return { ok: false, error: "The file is from a newer version of Sprocket." };
  if (!isRecord(raw.sections)) return { ok: false, error: "The file has no sections." };
  return {
    ok: true,
    file: {
      format: FILE_FORMAT,
      version: FILE_VERSION,
      exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : undefined,
      sections: raw.sections,
    },
  };
}

export function createSettingsFile(
  sections: Record<string, unknown>,
  now = new Date(),
): SettingsFile {
  return {
    format: FILE_FORMAT,
    version: FILE_VERSION,
    exportedAt: now.toISOString(),
    sections,
  };
}

export function checkSettingsSection(section: SectionId, raw: unknown) {
  const values = pickSettings(raw, settingsIn(section));
  return Object.keys(values).length ? values : null;
}

// Keys are recorded by the character they type, so Option on a Mac gives ones like `Alt+ç`.
const HOTKEY = /^[^\s<>"]{1,40}$/u;
const COMMAND_ID = /^[\w.:-]{1,80}$/;

export type Keybindings = Record<string, string[]>;

export function checkKeybindings(raw: unknown): Keybindings | null {
  if (!isRecord(raw)) return null;
  const out: Keybindings = {};
  for (const [id, keys] of Object.entries(raw)) {
    if (!COMMAND_ID.test(id) || !Array.isArray(keys)) continue;
    const valid = keys.filter((k): k is string => typeof k === "string" && HOTKEY.test(k));
    // An empty list means "no shortcut"; one emptied by bad entries falls back to the default.
    if (keys.length && !valid.length) continue;
    out[id] = valid.slice(0, 4);
  }
  return Object.keys(out).length ? out : null;
}

export interface WorkspaceData {
  name: string;
  dock: unknown;
  icon?: string;
  sidebar?: { view: "explorer" | "search" | "scm" | "extensions"; open: boolean; width: number };
  blockTheme?: string;
  includes: { sidebar: boolean; blockTheme: boolean };
  locked?: boolean;
  features?: WorkspaceFeatures;
  layout?: WorkspaceLayout;
}

export interface WorkspacesSection {
  saved: WorkspaceData[];
  layouts: Record<string, unknown>;
}

export const LAYOUT_PREFIX = "sprocket:layout:";
const LAYOUT_KEY = /^sprocket:layout:[\w:.-]{1,200}$/;
const ICON = /^[\w-]{1,60}$/;

export function isPlainJson(value: unknown, depth = 0): boolean {
  if (depth > 64) return false;
  if (value === null || typeof value === "boolean" || typeof value === "string") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((v) => isPlainJson(v, depth + 1));
  if (!isRecord(value) || Object.getPrototypeOf(value) !== Object.prototype) return false;
  return Object.entries(value).every(
    ([k, v]) => k !== "__proto__" && k !== "constructor" && isPlainJson(v, depth + 1),
  );
}

function checkSidebar(raw: unknown): WorkspaceData["sidebar"] {
  if (!isRecord(raw)) return undefined;
  const { view, open, width } = raw;
  if (!oneOf("explorer", "search", "scm", "extensions")(view)) return undefined;
  if (typeof open !== "boolean" || typeof width !== "number" || !Number.isFinite(width))
    return undefined;
  return { view, open, width: Math.min(Math.max(Math.round(width), 0), 4000) };
}

function checkWorkspace(raw: unknown): WorkspaceData | null {
  if (!isRecord(raw) || typeof raw.name !== "string") return null;
  const name = raw.name.trim().slice(0, 60);
  if (!name || !isRecord(raw.dock) || !isPlainJson(raw.dock)) return null;
  const sidebar = checkSidebar(raw.sidebar);
  const blockTheme = isThemeId(raw.blockTheme) ? raw.blockTheme : undefined;
  const includes = isRecord(raw.includes) ? raw.includes : {};
  const layout = parseWorkspaceLayout(raw.layout);
  return {
    name,
    dock: raw.dock,
    ...(typeof raw.icon === "string" && ICON.test(raw.icon) && { icon: raw.icon }),
    ...(sidebar && { sidebar }),
    ...(blockTheme && { blockTheme }),
    ...(raw.locked === true && { locked: true }),
    ...(isRecord(raw.features) && { features: parseFeatures(raw.features) }),
    ...(layout && { layout }),
    includes: {
      sidebar: (includes.sidebar === true || includes.sidebar === undefined) && Boolean(sidebar),
      blockTheme:
        (includes.blockTheme === true || includes.blockTheme === undefined) && Boolean(blockTheme),
    },
  };
}

export function checkWorkspaces(raw: unknown): WorkspacesSection | null {
  if (!isRecord(raw)) return null;
  const names = new Set<string>();
  const saved: WorkspaceData[] = [];
  for (const entry of Array.isArray(raw.saved) ? raw.saved.slice(0, 100) : []) {
    const workspace = checkWorkspace(entry);
    if (!workspace || names.has(workspace.name.toLowerCase())) continue;
    names.add(workspace.name.toLowerCase());
    saved.push(workspace);
  }
  const layouts: Record<string, unknown> = {};
  if (isRecord(raw.layouts))
    for (const [key, value] of Object.entries(raw.layouts))
      if (LAYOUT_KEY.test(key) && value !== null && isPlainJson(value)) layouts[key] = value;
  if (!saved.length && !Object.keys(layouts).length) return null;
  return { saved, layouts };
}

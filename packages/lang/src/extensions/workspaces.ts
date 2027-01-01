import {
  isTrusted,
  SIDE_VIEWS,
  type Extension,
  type SideView,
  type WorkspaceViews,
} from "../extensions.ts";
import { isObject } from "./schema.ts";

// A workspace is a whole editor profile: layout, views, panels, menus, commands, blocks,
// extensions and settings (ADR 0045). Everything here reads input it doesn't trust.

/** Studio panels a workspace can name. `game` is the running app (App in an app). */
export const STUDIO_PANELS = [
  "scene",
  "game",
  "peek",
  "inspector",
  "signals",
  "history",
  "output",
  "problems",
  "references",
  "assets",
  "mixer",
  "animation",
  "debugger",
] as const;
export type StudioPanel = (typeof STUDIO_PANELS)[number];

export const WORKSPACE_ICONS = [
  "layout",
  "grid",
  "dashboard",
  "columns",
  "stack",
  "window",
  "terminal",
  "code",
  "braces",
  "blocks",
  "branch",
  "database",
  "server",
  "chip",
  "bug",
  "flask",
  "microscope",
  "search",
  "focus",
  "target",
  "eye",
  "palette",
  "brush",
  "pencil",
  "ruler",
  "shapes",
  "image",
  "camera",
  "film",
  "music",
  "headphones",
  "microphone",
  "speaker",
  "sliders",
  "gamepad",
  "sword",
  "trophy",
  "dice",
  "run",
  "rocket",
  "plane",
  "car",
  "ship",
  "globe",
  "map",
  "compass",
  "planet",
  "moon",
  "sun",
  "star",
  "heart",
  "fire",
  "lightning",
  "lightbulb",
  "wand",
  "sparkles",
  "leaf",
  "seedling",
  "tree",
  "hammer",
  "tools",
  "scissors",
  "book",
  "graduation",
  "presentation",
  "document",
  "news",
  "briefcase",
  "home",
  "puzzle",
  "store",
  "users",
  "robot",
  "ghost",
  "smile",
  "cake",
  "cup",
  "key",
  "shield",
  "timer",
  "calendar",
  "chat",
  "phone",
  "computer",
  "keyboard",
  "mouse",
  "box",
  "archive",
  "flag",
  "bookmark",
  "chart",
  "table",
  "football",
  "basketball",
  "snowflake",
  "rainbow",
  "cloud",
] as const;
export type WorkspaceIcon = (typeof WORKSPACE_ICONS)[number];

export const WORKSPACE_PRESETS = ["app", "game", "code", "lesson"] as const;
export type WorkspacePreset = (typeof WORKSPACE_PRESETS)[number];

export type SettingOverride = string | number | boolean;

/** What a workspace lets you use. Anything left out is all of it. */
export interface WorkspaceFeatures {
  views?: WorkspaceViews;
  /**
   * The only panels that open: studio panels by name (`"scene"`, `"game"`, `"inspector"`) and an
   * extension's as `"<extension id>/<panel>"`. Script tabs, Settings and extension pages always open.
   */
  panels?: string[];
  /** Panels it leaves out, by the same names. */
  hidePanels?: string[];
  /** The only title bar menus, by name (`"File"`, `"Run"`). The desktop app's own menus always show. */
  menus?: string[];
  /**
   * Commands it hides, by id or the start of one: `"git"` hides `git.commit` and the rest, and
   * `"ext:sprocket.cloud"` an extension's.
   */
  hideCommands?: string[];
  /** Narrows the add-block menu, as in `WorkspaceOptions.blocks`. */
  blocks?: string[];
  /** The only installed extensions that work here, by id. The one it comes from always does. */
  extensions?: string[];
  /** Settings it lays over yours while it's open, by id (`"editor.splitViews"`). Yours aren't changed. */
  settings?: Record<string, SettingOverride>;
  /**
   * Switching to it keeps the editor area's open tabs, in place of the ones it had. Tabs for panels
   * it leaves out still close.
   */
  keepOpenEditors?: boolean;
}

/** Where its panels start. Each workspace keeps its own layout after that. */
export interface WorkspaceLayout {
  /** Like a new app, game, code project or lesson. The project's kind if left out. */
  preset?: WorkspacePreset;
  /** Panels in the Secondary Side Bar, in order. */
  side?: string[];
  /** Panels in the bottom bar, in order. */
  bottom?: string[];
}

/** A workspace an extension adds to the Workspaces menu. */
export interface WorkspaceContribution extends WorkspaceFeatures {
  /** Unique within the extension. */
  id: string;
  title: string;
  icon?: WorkspaceIcon;
  description?: string;
  layout?: WorkspaceLayout;
  /** Its panels can't be moved or closed. Only built-in and trusted extensions can lock one. */
  locked?: boolean;
}

/** The workspace a project an extension opens comes with, like a lesson's. */
export interface ProjectWorkspace extends Omit<WorkspaceContribution, "id" | "title"> {
  /** Shown in Workspaces. The project's title if left out. */
  title?: string;
  /** While its project is open, no other workspace can be picked. Only built-in and trusted extensions can force one. */
  force?: boolean;
}

const PANEL_NAME = /^(?:[a-z0-9-]+(?:\.[a-z0-9-]+)+\/)?[A-Za-z][\w.-]{0,40}$/;
const COMMAND_ID = /^[A-Za-z][\w.:-]{0,120}$/;
const SETTING_ID = /^[a-z][\w]*(?:\.[A-Za-z][\w]*){1,3}$/;
const ID = /^[A-Za-z][\w.-]{0,40}$/;
const EXTENSION_ID = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const VIEW_KEYS = [
  "explorer",
  "inspector",
  "output",
  "typescript",
  "html",
  "pageEditing",
  "menubar",
] as const;

const text = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= max;
const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  list.some((x) => x === v);
const strings = (v: unknown, test: (s: string) => boolean, max: number) =>
  Array.isArray(v)
    ? [...new Set(v.filter((s): s is string => typeof s === "string" && test(s)))].slice(0, max)
    : undefined;

export function parseViews(input: unknown): WorkspaceViews {
  const shown: WorkspaceViews = {};
  if (!isObject(input)) return shown;
  for (const key of VIEW_KEYS) if (typeof input[key] === "boolean") shown[key] = input[key];
  const sideViews = strings(input.sideViews, (v) => isOneOf(SIDE_VIEWS, v), SIDE_VIEWS.length);
  if (sideViews) shown.sideViews = sideViews as SideView[];
  return shown;
}

/** The features in untrusted input; unknown or malformed entries are left out. */
export function parseFeatures(input: unknown): WorkspaceFeatures {
  if (!isObject(input)) return {};
  const out: WorkspaceFeatures = {};
  if (isObject(input.views)) out.views = parseViews(input.views);
  const panels = strings(input.panels, (p) => PANEL_NAME.test(p), 40);
  if (panels) out.panels = panels;
  const hidePanels = strings(input.hidePanels, (p) => PANEL_NAME.test(p), 40);
  if (hidePanels) out.hidePanels = hidePanels;
  const menus = strings(input.menus, (m) => text(m, 20), 12);
  if (menus) out.menus = menus;
  const hide = strings(input.hideCommands, (c) => COMMAND_ID.test(c), 100);
  if (hide) out.hideCommands = hide;
  const blocks = strings(input.blocks, (b) => text(b, 120), 200);
  if (blocks) out.blocks = blocks;
  const extensions = strings(input.extensions, (e) => EXTENSION_ID.test(e), 50);
  if (extensions) out.extensions = extensions;
  if (isObject(input.settings)) {
    const settings: Record<string, SettingOverride> = {};
    for (const [id, value] of Object.entries(input.settings).slice(0, 50))
      if (
        SETTING_ID.test(id) &&
        (typeof value === "boolean" ||
          (typeof value === "number" && Number.isFinite(value)) ||
          text(value, 200))
      )
        settings[id] = value;
    out.settings = settings;
  }
  if (typeof input.keepOpenEditors === "boolean") out.keepOpenEditors = input.keepOpenEditors;
  return out;
}

export function parseWorkspaceLayout(input: unknown): WorkspaceLayout | undefined {
  if (!isObject(input)) return undefined;
  const layout: WorkspaceLayout = {};
  if (isOneOf(WORKSPACE_PRESETS, input.preset)) layout.preset = input.preset;
  const side = strings(input.side, (p) => PANEL_NAME.test(p), 12);
  if (side) layout.side = side;
  const bottom = strings(input.bottom, (p) => PANEL_NAME.test(p), 12);
  if (bottom) layout.bottom = bottom;
  return layout;
}

function parseShared(input: Record<string, unknown>) {
  const { icon, description, layout, locked } = input;
  const parsedLayout = parseWorkspaceLayout(layout);
  return {
    ...parseFeatures(input),
    ...(isOneOf(WORKSPACE_ICONS, icon) && { icon }),
    ...(text(description, 200) && { description }),
    ...(parsedLayout && { layout: parsedLayout }),
    ...(locked === true && { locked }),
  };
}

export type CheckedWorkspace =
  | { ok: true; value: WorkspaceContribution }
  | { ok: false; error: string };

/** A workspace in a manifest's `contributes.workspaces`. */
export function checkWorkspace(input: unknown): CheckedWorkspace {
  if (!isObject(input)) return { ok: false, error: "A workspace needs to be an object." };
  const { id, title } = input;
  if (typeof id !== "string" || !ID.test(id))
    return { ok: false, error: "A workspace needs an id." };
  if (!text(title, 40))
    return { ok: false, error: `Workspace \`${id}\` needs a title, up to 40 characters.` };
  return { ok: true, value: { id, title, ...parseShared(input) } };
}

/** The workspace `workspace.open` was given inline, or undefined when it can't be read. */
export function parseProjectWorkspace(input: unknown): ProjectWorkspace | undefined {
  if (!isObject(input)) return undefined;
  const { title, force } = input;
  return {
    ...(text(title, 80) && { title }),
    ...parseShared(input),
    ...(force === true && { force }),
  };
}

/** What an extension's own workspace may keep: locking and forcing need a built-in or trusted one. */
export function trustedWorkspace<T extends { locked?: boolean; force?: boolean }>(
  extension: Pick<Extension, "builtIn" | "trusted">,
  workspace: T,
): { workspace: T; problems: string[] } {
  if (isTrusted(extension as Extension)) return { workspace, problems: [] };
  const { locked, force, ...rest } = workspace;
  const problems: string[] = [];
  if (locked) problems.push("Only built-in and trusted extensions can lock a workspace.");
  if (force) problems.push("Only built-in and trusted extensions can force a workspace.");
  return { workspace: rest as T, problems };
}

/** A panel's name as features list it: the studio's by name, an extension's as `<id>/<panel>`. */
export function qualifyPanel(name: string, extension: string) {
  return isOneOf(STUDIO_PANELS, name) || name.includes("/") ? name : `${extension}/${name}`;
}

/** Bare panel names in features from an extension mean its own panels. */
export function qualifyFeatures<T extends WorkspaceFeatures & { layout?: WorkspaceLayout }>(
  workspace: T,
  extension: string,
): T {
  const q = (list?: string[]) => list?.map((name) => qualifyPanel(name, extension));
  const panels = q(workspace.panels);
  const hidePanels = q(workspace.hidePanels);
  const layout = workspace.layout && {
    ...workspace.layout,
    ...(workspace.layout.side && { side: q(workspace.layout.side) }),
    ...(workspace.layout.bottom && { bottom: q(workspace.layout.bottom) }),
  };
  return {
    ...workspace,
    ...(panels && { panels }),
    ...(hidePanels && { hidePanels }),
    ...(layout && { layout }),
  };
}

const narrow = (a?: string[], b?: string[]) => (a && b ? a.filter((x) => b.includes(x)) : (a ?? b));

/** Both at once: a view, panel, menu or block stays only if both allow it. Later settings win. */
export function mergeFeatures(a: WorkspaceFeatures, b: WorkspaceFeatures): WorkspaceFeatures {
  const out: WorkspaceFeatures = {};
  if (a.views || b.views) {
    const views: WorkspaceViews = {};
    for (const key of VIEW_KEYS) {
      const on = a.views?.[key] === false || b.views?.[key] === false ? false : undefined;
      if (on === false) views[key] = false;
    }
    const sideViews = narrow(a.views?.sideViews, b.views?.sideViews) as SideView[] | undefined;
    if (sideViews) views.sideViews = sideViews;
    out.views = views;
  }
  const panels = narrow(a.panels, b.panels);
  if (panels) out.panels = panels;
  const menus = narrow(a.menus, b.menus);
  if (menus) out.menus = menus;
  const blocks = narrow(a.blocks, b.blocks);
  if (blocks) out.blocks = blocks;
  const extensions = narrow(a.extensions, b.extensions);
  if (extensions) out.extensions = extensions;
  if (a.hideCommands || b.hideCommands)
    out.hideCommands = [...new Set([...(a.hideCommands ?? []), ...(b.hideCommands ?? [])])];
  if (a.hidePanels || b.hidePanels)
    out.hidePanels = [...new Set([...(a.hidePanels ?? []), ...(b.hidePanels ?? [])])];
  if (a.settings || b.settings) out.settings = { ...a.settings, ...b.settings };
  const keepOpenEditors = b.keepOpenEditors ?? a.keepOpenEditors;
  if (keepOpenEditors !== undefined) out.keepOpenEditors = keepOpenEditors;
  return out;
}

export function panelAllowed(features: WorkspaceFeatures, name: string) {
  return (
    (!features.panels || features.panels.includes(name)) && !features.hidePanels?.includes(name)
  );
}

export function menuAllowed(features: WorkspaceFeatures, menu: string) {
  return !features.menus || features.menus.some((m) => m.toLowerCase() === menu.toLowerCase());
}

export function commandAllowed(features: WorkspaceFeatures, id: string) {
  return !features.hideCommands?.some(
    (h) => id === h || id.startsWith(`${h}.`) || id.startsWith(`${h}:`),
  );
}

/** Whether an extension works here. `from` is the extension the workspace comes from. */
export function extensionAllowed(features: WorkspaceFeatures, id: string, from?: string) {
  return !features.extensions || id === from || features.extensions.includes(id);
}

const PROJECT_KINDS = ["blocks", "variables"];

/** Only adds things to a project, like blocks (ADR 0058). One that also changes the editor isn't one. */
export function isProjectExtension({
  contributes,
  contributionPoints,
}: Pick<Extension, "contributes" | "contributionPoints">) {
  const adds = Object.keys(contributes).filter((kind) => contributes[kind]?.length);
  return (
    adds.length > 0 &&
    adds.every((kind) => PROJECT_KINDS.includes(kind)) &&
    !contributionPoints?.length
  );
}

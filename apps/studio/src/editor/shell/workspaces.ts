import { useSyncExternalStore } from "react";
import {
  extensions,
  panelAllowed,
  STUDIO_PANELS,
  type WorkspaceContribution,
  type WorkspaceFeatures,
  type WorkspaceLayout,
} from "@sprocket/lang";
import type { BlockColors } from "../../prefs.ts";
import type { SidebarState } from "../sidebar/sidebar.ts";
import { emit } from "../../listeners.ts";
import { store, type WorkspaceOwner } from "../../project/store.ts";
import { setSetting, setSettingOverrides } from "../../settings.ts";
import { LAYOUT_PREFIX } from "../../settings/schema.ts";

// A workspace is a whole editor profile (ADR 0045): Basic or Advanced (ADR 0097), yours, an
// extension's, or the one a project an extension opened comes with, like a lesson's.

export interface WorkspaceIncludes {
  sidebar: boolean;
  blockTheme: boolean;
}

export interface SavedWorkspace {
  name: string;
  dock: unknown;
  icon?: string;
  sidebar?: SidebarState;
  blockTheme?: BlockColors;
  includes: WorkspaceIncludes;
  locked?: boolean;
  features?: WorkspaceFeatures;
  /** Where Reset Layout goes, when it was copied from an extension's workspace. */
  layout?: WorkspaceLayout;
}

/** One an extension adds, with where it comes from. */
export interface ContributedWorkspace extends WorkspaceContribution {
  extension: string;
  extensionName: string;
}

export type BuiltInWorkspace = "basic" | "advanced";

type Choice = { builtIn: BuiltInWorkspace } | { saved: string } | { extension: string; id: string };

export interface CurrentWorkspace {
  /** Stable while the same workspace is open: `basic`, `create` (Advanced), `saved:<name>`, `ext:<extension>:<id>`, `project:<extension>:<id>`. */
  key: string;
  kind: BuiltInWorkspace | "saved" | "contributed" | "project";
  name: string;
  icon?: string;
  features: WorkspaceFeatures;
  locked: boolean;
  /** Nothing else can be picked while it's open. */
  forced: boolean;
  /** The extension it comes from. */
  from?: string;
  layout?: WorkspaceLayout;
  saved?: SavedWorkspace;
}

export const RESERVED_WORKSPACES = ["Basic", "Advanced", "Create", "Academy"];

const KEY = "sprocket:workspaces";
const ACTIVE_KEY = "sprocket:workspace";
/** Set once someone has used Advanced, so opening it again never changes their settings. */
const ADVANCED_KEY = "sprocket:used-advanced";
const listeners = new Set<() => void>();
const hasStorage = typeof localStorage !== "undefined";

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "null") as T) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Kept for this session only.
  }
}

function readChoice(): Choice | null {
  const raw = read<unknown>(ACTIVE_KEY, null);
  if (raw === "basic" || raw === "advanced") return { builtIn: raw };
  if (raw && typeof raw === "object") {
    const { saved, extension, id } = raw as Record<string, unknown>;
    if (typeof saved === "string") return { saved };
    if (typeof extension === "string" && typeof id === "string") return { extension, id };
  }
  return null;
}

/** Nobody has arranged anything in this browser yet. */
function isNewHere() {
  try {
    return !Object.keys(localStorage).some(
      (key) => key === KEY || key === ACTIVE_KEY || key.startsWith(LAYOUT_PREFIX),
    );
  } catch {
    return false;
  }
}

const writeChoice = (choice: Choice | null) =>
  write(ACTIVE_KEY, choice && "builtIn" in choice ? choice.builtIn : choice);

let saved: SavedWorkspace[] = hasStorage ? read<SavedWorkspace[]>(KEY, []) : [];
let choice: Choice | null = hasStorage ? readChoice() : null;
if (
  choice &&
  "saved" in choice &&
  !saved.some((w) => w.name === (choice as { saved: string }).saved)
)
  choice = null;
// New people start in Basic. Everyone else keeps Advanced, which was the only one before.
if (hasStorage && !import.meta.env.SPROCKET_PLAYER) {
  if (isNewHere()) {
    choice = { builtIn: "basic" };
    writeChoice(choice);
  }
  if (!isBasic(choice) && !read(ADVANCED_KEY, false)) write(ADVANCED_KEY, true);
}
let contributed: ContributedWorkspace[] = [];
// Picked while an extension's project was open without forcing its own; until that project closes.
let escapedFrom: string | null = null;

function isBasic(c: Choice | null) {
  return !!c && "builtIn" in c && c.builtIn === "basic";
}

const activeName = () => (choice && "saved" in choice ? choice.saved : null);
const choiceKey = (c: Choice | null) =>
  !c || "builtIn" in c ? null : "saved" in c ? `saved:${c.saved}` : `ext:${c.extension}:${c.id}`;

let snapshot = { saved, active: activeName(), chosen: choiceKey(choice), contributed };

function changed() {
  snapshot = { saved, active: activeName(), chosen: choiceKey(choice), contributed };
  emit(listeners);
  applySettings();
}

function commit(next: SavedWorkspace[]) {
  saved = next;
  write(KEY, saved);
  const name = activeName();
  if (name && !saved.some((w) => w.name === name)) setActiveWorkspace(null);
  else changed();
}

function subscribe(l: () => void) {
  listeners.add(l);
  const stop = store.subscribe(l);
  return () => {
    listeners.delete(l);
    stop();
  };
}

export function useWorkspaces() {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => snapshot,
  );
}

/** The saved workspace whose layout is in use now, if any. */
export function activeWorkspace() {
  const current = currentWorkspace();
  return current.kind === "saved" ? (current.saved ?? null) : null;
}

export function getWorkspace(name: string) {
  return saved.find((w) => w.name === name);
}

/** The name of the extension that opened the project, like Academy. */
export function ownerName() {
  const id = store.state.owner?.extension;
  return id === undefined ? undefined : (extensions().find((e) => e.id === id)?.name ?? id);
}

const ownerKey = (owner: WorkspaceOwner) => `${owner.extension}:${owner.id}`;

function escape() {
  const { owner } = store.state;
  escapedFrom = owner && !owner.workspace?.forced ? ownerKey(owner) : null;
}

export function setActiveWorkspace(name: string | null) {
  choice = name === null ? null : { saved: name };
  writeChoice(choice);
  escape();
  changed();
}

export function setBuiltInWorkspace(builtIn: BuiltInWorkspace) {
  choice = { builtIn };
  writeChoice(choice);
  escape();
  if (builtIn === "advanced" && !read(ADVANCED_KEY, false)) {
    write(ADVANCED_KEY, true);
    // Someone coming from Basic gets the split layout. They can turn it off in Settings.
    setSetting("editor.splitViews", true);
  }
  changed();
}

/** The built-in one that the picked workspace is, or is under. */
export const builtInWorkspace = (): BuiltInWorkspace => (isBasic(choice) ? "basic" : "advanced");

export function setContributedWorkspace(extension: string, id: string) {
  choice = { extension, id };
  writeChoice(choice);
  escape();
  changed();
}

/** Back to the open project's own workspace, after picking another one in it. */
export function returnToProjectWorkspace() {
  escapedFrom = null;
  changed();
}

export function workspaceNameTaken(name: string, except?: string) {
  const wanted = name.trim().toLowerCase();
  // One made before its name was reserved keeps it.
  if (except && wanted === except.toLowerCase()) return false;
  if (RESERVED_WORKSPACES.some((n) => n.toLowerCase() === wanted)) return true;
  return saved.some((w) => w.name !== except && w.name.toLowerCase() === wanted);
}

export function saveWorkspace(workspace: SavedWorkspace, replacing?: string) {
  const from = replacing ?? workspace.name;
  const index = saved.findIndex((w) => w.name === from);
  const next = [...saved];
  if (index >= 0) next[index] = workspace;
  else next.push(workspace);
  if (activeName() === from && workspace.name !== from) {
    choice = { saved: workspace.name };
    writeChoice(choice);
  }
  commit(next);
}

export function updateActiveWorkspace(dock: unknown) {
  const name = activeWorkspace()?.name;
  if (!name) return;
  saved = saved.map((w) => (w.name === name ? { ...w, dock } : w));
  write(KEY, saved);
}

export function removeWorkspace(name: string) {
  commit(saved.filter((w) => w.name !== name));
}

export function savedWorkspaces() {
  return saved;
}

export function importWorkspaces(list: SavedWorkspace[]) {
  const reserved = new Set(RESERVED_WORKSPACES.map((n) => n.toLowerCase()));
  const next = [...saved];
  let added = 0;
  let replaced = 0;
  let skipped = 0;
  for (const workspace of list) {
    const lower = workspace.name.toLowerCase();
    if (reserved.has(lower)) {
      skipped++;
      continue;
    }
    const index = next.findIndex((w) => w.name.toLowerCase() === lower);
    if (index >= 0) {
      next[index] = workspace;
      replaced++;
    } else {
      next.push(workspace);
      added++;
    }
  }
  if (added || replaced) commit(next);
  return { added, replaced, skipped };
}

/** Installed extensions' workspaces, from `extensions/installed.ts` as it registers them. */
export function setContributedWorkspaces(list: ContributedWorkspace[]) {
  if (JSON.stringify(list) === JSON.stringify(contributed)) return;
  contributed = list;
  changed();
}

export function contributedWorkspaces() {
  return contributed;
}

export const BUILT_IN_FEATURES: Record<BuiltInWorkspace, WorkspaceFeatures> = {
  basic: {
    hidePanels: ["signals", "mixer", "debugger"],
    hideCommands: ["git.stageAll", "git.unstageAll"],
    settings: { "editor.splitViews": false },
    keepOpenEditors: true,
  },
  advanced: { keepOpenEditors: true },
};

/** Commands that only work with a panel. Continue and the steps stay without the Debugger, because a very slow frame pauses the project too. */
const PANEL_COMMANDS: Record<string, string[]> = {
  ...Object.fromEntries(STUDIO_PANELS.map((panel) => [panel, [`panel.${panel}`]])),
  game: [],
  scene: [],
  peek: [],
  debugger: [
    "debug.show",
    "debug.pause",
    "debug.toggleBreakpoint",
    "debug.logpoint",
    "panel.savedData",
  ],
};

/** Its features, with the commands of the panels it leaves out hidden too. */
function withPanelCommands(features: WorkspaceFeatures): WorkspaceFeatures {
  const hidden = STUDIO_PANELS.filter((panel) => !panelAllowed(features, panel));
  const commands = hidden.flatMap((panel) => PANEL_COMMANDS[panel] ?? []);
  if (!commands.length) return features;
  return {
    ...features,
    hideCommands: [...new Set([...(features.hideCommands ?? []), ...commands])],
  };
}

const ADVANCED: CurrentWorkspace = {
  key: "create",
  kind: "advanced",
  name: "Advanced",
  icon: "hammer",
  features: BUILT_IN_FEATURES.advanced,
  locked: false,
  forced: false,
};

const BASIC: CurrentWorkspace = {
  key: "basic",
  kind: "basic",
  name: "Basic",
  icon: "seedling",
  features: withPanelCommands(BUILT_IN_FEATURES.basic),
  locked: false,
  forced: false,
};

function projectWorkspace(owner: WorkspaceOwner): CurrentWorkspace {
  const workspace = owner.workspace;
  return {
    key: `project:${ownerKey(owner)}`,
    kind: "project",
    name: workspace?.title ?? owner.title,
    ...(workspace?.icon && { icon: workspace.icon }),
    features: workspace?.features ?? {
      views: owner.views,
      extensions: owner.extensions,
      ...(owner.blocks && { blocks: owner.blocks }),
    },
    locked: !!workspace?.locked,
    forced: !!workspace?.forced,
    from: owner.extension,
    ...(workspace?.layout && { layout: workspace.layout }),
  };
}

export function contributedFeatures({
  extension: _e,
  extensionName: _n,
  id: _i,
  description: _d,
  title: _t,
  icon: _c,
  layout: _l,
  locked: _k,
  ...features
}: ContributedWorkspace): WorkspaceFeatures {
  return features;
}

function chosenWorkspace(): CurrentWorkspace {
  if (!choice) return ADVANCED;
  if ("builtIn" in choice) return choice.builtIn === "basic" ? BASIC : ADVANCED;
  if ("saved" in choice) {
    const workspace = getWorkspace(choice.saved);
    if (!workspace) return ADVANCED;
    return {
      key: `saved:${workspace.name}`,
      kind: "saved",
      name: workspace.name,
      ...(workspace.icon && { icon: workspace.icon }),
      features: withPanelCommands(workspace.features ?? {}),
      locked: !!workspace.locked,
      forced: false,
      ...(workspace.layout && { layout: workspace.layout }),
      saved: workspace,
    };
  }
  const { extension, id } = choice;
  const workspace = contributed.find((w) => w.extension === extension && w.id === id);
  if (!workspace) return ADVANCED;
  const { title, icon, layout, locked } = workspace;
  return {
    key: `ext:${extension}:${id}`,
    kind: "contributed",
    name: title,
    ...(icon && { icon }),
    features: contributedFeatures(workspace),
    locked: !!locked,
    forced: false,
    from: extension,
    ...(layout && { layout }),
  };
}

let cached: { inputs: unknown[]; value: CurrentWorkspace } | null = null;

/** The workspace in use now: a forced or unescaped project workspace, else the one you picked. */
export function currentWorkspace(): CurrentWorkspace {
  const { owner } = store.state;
  const inputs = [owner, saved, choice, contributed, escapedFrom];
  if (cached && cached.inputs.every((v, i) => v === inputs[i])) return cached.value;
  const value =
    owner && (owner.workspace?.forced || escapedFrom !== ownerKey(owner))
      ? projectWorkspace(owner)
      : chosenWorkspace();
  cached = { inputs, value };
  return value;
}

export function useCurrentWorkspace() {
  return useSyncExternalStore(subscribe, currentWorkspace, () => ADVANCED);
}

/** Runs after the saved, picked or contributed workspaces change. */
export function onWorkspaceChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Without the Debugger, breakpoints are off: nothing would say why the project paused. */
export const hasDebugger = () => panelAllowed(currentWorkspace().features, "debugger");

export const useHasDebugger = () => panelAllowed(useCurrentWorkspace().features, "debugger");

export const useWorkspaceLocked = () => useCurrentWorkspace().locked;

function applySettings() {
  setSettingOverrides(currentWorkspace().features.settings ?? {});
}

if (typeof window !== "undefined") {
  let owner = store.state.owner;
  const stop = store.subscribe(() => {
    if (store.state.owner === owner) return;
    owner = store.state.owner;
    if (!owner) escapedFrom = null;
    applySettings();
  });
  applySettings();
  import.meta.hot?.dispose(stop);
}

export interface WorkspaceDialogTarget {
  select:
    | "basic"
    | "create"
    | "new"
    | `builtin:${string}`
    | `saved:${string}`
    | `ext:${string}`
    | `contributed:${string}`;
  copyFrom?: string;
}

// The menu bar opens the dialog from outside its React tree.
let dialogTarget: WorkspaceDialogTarget | null = null;
const dialogListeners = new Set<() => void>();
export function openWorkspaces(target: WorkspaceDialogTarget | null) {
  dialogTarget = target;
  emit(dialogListeners);
}
export function useWorkspaceDialog() {
  return useSyncExternalStore(
    (l) => {
      dialogListeners.add(l);
      return () => dialogListeners.delete(l);
    },
    () => dialogTarget,
    () => null,
  );
}

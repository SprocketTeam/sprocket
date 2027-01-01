import type { WorkspaceFeatures } from "@sprocket/lang";
import type { BlockColors } from "../../prefs.ts";
import { getSetting } from "../../settings.ts";
import { savedSidebar, type SidebarState } from "../sidebar/sidebar.ts";
import { layoutSnapshot, storedLayout } from "./dock/dock.ts";
import { ADVANCED, BASIC } from "./workspaceMenu.ts";
import {
  BUILT_IN_FEATURES,
  contributedFeatures,
  contributedWorkspaces,
  currentWorkspace,
  getWorkspace,
  saveWorkspace,
  workspaceNameTaken,
  type SavedWorkspace,
} from "./workspaces.ts";

interface Captured {
  dock: unknown;
  sidebar: SidebarState;
  blockTheme: BlockColors;
}

export function captureCurrent(): Captured {
  return {
    dock: layoutSnapshot(),
    sidebar: { ...savedSidebar() },
    blockTheme: getSetting("appearance.blockColors"),
  };
}

const isOpen = (key: string) => currentWorkspace().key === key;

/** A layout to start a workspace from: `current`, a built-in one's, or a saved one's. */
export function captureSource(source: string): Captured {
  const current = captureCurrent();
  if (source === BASIC || source === ADVANCED) {
    const key = source === BASIC ? "basic" : "create";
    // An empty layout starts from the project's preset.
    return isOpen(key) ? current : { ...current, dock: storedLayout(key) ?? {} };
  }
  const workspace = source.startsWith("saved:") && getWorkspace(source.slice("saved:".length));
  if (!workspace) return current;
  return {
    dock: workspace.dock,
    sidebar: workspace.sidebar ?? current.sidebar,
    blockTheme: workspace.blockTheme ?? current.blockTheme,
  };
}

/** What the open workspace offers, for a new one saved from it; a lesson's isn't copied. */
export function currentFeatures(): WorkspaceFeatures {
  const current = currentWorkspace();
  if (current.kind === "basic" || current.kind === "advanced")
    return BUILT_IN_FEATURES[current.kind];
  if (current.kind === "saved") return current.saved?.features ?? {};
  return current.kind === "contributed" ? withSource(current.features, current.from!) : {};
}

/** An extension always works in its own workspace, so a copy has to list it. */
const withSource = (features: WorkspaceFeatures, extension: string): WorkspaceFeatures =>
  features.extensions
    ? { ...features, extensions: [...new Set([...features.extensions, extension])] }
    : features;

function uniqueName(base: string) {
  let name = base;
  for (let n = 2; workspaceNameTaken(name); n++) name = `${base} ${n}`;
  return name;
}

function copyOf(value: string): SavedWorkspace | undefined {
  if (value.startsWith("saved:")) return getWorkspace(value.slice("saved:".length));
  const includes = { sidebar: false, blockTheme: false };
  if (value === BASIC || value === ADVANCED)
    return {
      name: value === BASIC ? "Basic" : "Advanced",
      icon: value === BASIC ? "seedling" : "hammer",
      dock: captureSource(value).dock,
      includes,
      features: BUILT_IN_FEATURES[value === BASIC ? "basic" : "advanced"],
    };
  const found = contributedWorkspaces().find((w) => value === `contributed:${w.extension}:${w.id}`);
  if (!found) return undefined;
  const key = `ext:${found.extension}:${found.id}` as const;
  return {
    name: found.title,
    ...(found.icon && { icon: found.icon }),
    dock: isOpen(key) ? layoutSnapshot() : (storedLayout(key) ?? {}),
    includes,
    ...(found.locked && { locked: true }),
    ...(found.layout && { layout: found.layout }),
    features: withSource(contributedFeatures(found), found.extension),
  };
}

/** Saves a copy as a custom workspace and returns its name. */
export function duplicateWorkspace(value: string): string | undefined {
  const copy = copyOf(value);
  if (!copy) return undefined;
  const name = uniqueName(`${copy.name} copy`);
  saveWorkspace({ ...copy, name });
  return name;
}

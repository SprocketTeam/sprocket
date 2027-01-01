import { useDevState, viewOverrides } from "../../../devtools/flags.ts";
import type { AddPanelPositionOptions } from "dockview-react";
import {
  findExtension,
  panelAllowed,
  SIDE_VIEWS,
  type SideView,
  type WorkspaceViews,
} from "@sprocket/lang";
import { store } from "../../../project/store.ts";
import { currentWorkspace, useCurrentWorkspace } from "../workspaces.ts";
import { isMobileViewport } from "../mobile.ts";
import { forgetChoices } from "./choices.ts";
import { state, type BarName, BAR_NAMES, type BarArea, isBarView } from "./state.ts";

export function layoutKey(part: "dock" | "choices" | BarName | `sections:${string}`) {
  // Phones keep their own saved layout so the desktop one survives.
  const phone =
    part === "dock" || part === "choices" || BAR_NAMES.includes(part as BarName)
      ? mobileSuffix()
      : "";
  const { owner } = store.state;
  const current = currentWorkspace();
  if (current.kind === "project" && owner)
    return `sprocket:layout:${part}:ext:${owner.extension}:${owner.id}${phone}`;
  // An extension's workspace keeps one layout for every project, as a saved one does.
  if (current.kind === "contributed" && part !== "sidebar" && !part.startsWith("sections:"))
    return `sprocket:layout:${part}:workspace:${current.key.slice("ext:".length)}${phone}`;
  // A saved workspace's layout is in the workspace; only whether its bars are open is here.
  if (current.kind === "saved" && (part === "bottom" || part === "right"))
    return `sprocket:layout:${part}:${current.key}${phone}`;
  // Basic has fewer panels, and opening it would take them out of Advanced's layout.
  const basic = current.key === "basic" ? ":basic" : "";
  if (part === "dock") return createDockKey() + basic + phone;
  if (part === "bottom" || part === "right" || part === "choices")
    return projectLayoutKey(part) + basic + phone;
  return `sprocket:layout:${part}:studio${phone}`;
}

const mobileSuffix = () => (isMobileViewport() ? ":mobile" : "");

// Each project keeps its own dock and bars; the sidebar is the same everywhere.
const projectLayoutKey = (
  part: "dock" | "bottom" | "right" | "choices" | "editors",
  workspace = store.state.workspace,
) => `sprocket:layout:${part}:project:${workspace}`;

/** What the person opened and closed in a project, for what every workspace shows the same. */
export const projectChoicesKey = (workspace: string) => projectLayoutKey("choices", workspace);

/** The open project's own layout, as Advanced shows it. */
export function createDockKey() {
  return projectLayoutKey("dock");
}

/** The project's editor area as it was last, in any workspace. */
export const editorsKey = () => projectLayoutKey("editors") + mobileSuffix();

/** The open project's dock in Basic while in Advanced, and the other way around. */
export const otherBuiltInDockKey = () =>
  createDockKey() + (currentWorkspace().key === "basic" ? "" : ":basic") + mobileSuffix();

/** Drops a deleted project's layouts. */
export function forgetProjectLayout(workspace: string) {
  forgetChoices(projectChoicesKey(workspace));
  try {
    const parts = ["dock", "bottom", "right", "choices", "editors"] as const;
    const prefixes = parts.map((part) => projectLayoutKey(part, workspace));
    for (const key of Object.keys(localStorage))
      if (prefixes.some((p) => key === p || key.startsWith(`${p}:`))) localStorage.removeItem(key);
  } catch {}
}

/** The studio views the open workspace shows: all of them, unless it hides some. */
export function workspaceViews(): Required<WorkspaceViews> {
  const current = currentWorkspace();
  return {
    explorer: true,
    inspector: true,
    output: true,
    typescript: true,
    html: true,
    pageEditing: true,
    menubar: true,
    sideViews: [...SIDE_VIEWS],
    ...current.features.views,
    ...(current.kind === "project" && viewOverrides()),
  };
}

export const sideViewShown = (view: SideView) => workspaceViews().sideViews.includes(view);

/** `workspaceViews()`, again whenever the workspace or the devtools overrides change. */
export function useWorkspaceViews() {
  useCurrentWorkspace();
  useDevState();
  return workspaceViews();
}

export const sidePanelId = (extension: string, panel: string) => `side:${extension}:${panel}`;
export const bottomPanelId = (extension: string, panel: string) => `bottom:${extension}:${panel}`;

const STUDIO_NAMES: Record<string, string> = { preview: "game" };
const EXTENSION_PANEL = /^(?:side|bottom|extview):([^:]+):(.+)$/;

/**
 * A dock panel's name as workspaces list it (`game`, `sprocket.academy/lesson`), or null for tabs
 * every workspace has: scripts, Settings, extension pages and the like.
 */
export function dockPanelName(id: string): string | null {
  if (STUDIO_NAMES[id]) return STUDIO_NAMES[id];
  if (TAB_PANELS.has(id)) return id;
  const match = EXTENSION_PANEL.exec(id);
  return match ? `${match[1]}/${match[2]}` : null;
}

const TAB_PANELS = new Set([
  "scene",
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
]);

/** Whether the open workspace lets this dock panel open. */
export function dockPanelAllowed(id: string) {
  const name = dockPanelName(id);
  return name === null || panelAllowed(currentWorkspace().features, name);
}

export type BarPanel = { id: string; extension: string; panel: string; title: string };

function extensionPanel(name: string, area: BarArea): BarPanel | null {
  const [extension, panel] = name.split("/");
  if (!extension || !panel) return null;
  const declared = findExtension(extension)?.contributes.panels?.find((p) => p.id === panel);
  if (!declared) return null;
  return {
    id: (area === "right" ? sidePanelId : bottomPanelId)(extension, panel),
    extension,
    panel,
    title: declared.title,
  };
}

/** The studio and extension panels a workspace's layout puts in a bar, or null to use the usual ones. */
export function plannedBarPanels(area: BarArea): (string | BarPanel)[] | null {
  const planned = currentWorkspace().layout?.[area === "right" ? "side" : "bottom"];
  if (!planned) return null;
  return planned.flatMap((name): (string | BarPanel)[] => {
    if (isBarView(name)) return [name];
    const panel = extensionPanel(name, area);
    return panel ? [panel] : [];
  });
}

/** The open project's own panels for a bar, from the extension that opened it. */
export function ownedSidePanels(area: BarArea = "right"): BarPanel[] {
  const { owner } = store.state;
  if (!owner || currentWorkspace().kind !== "project") return [];
  const declared = findExtension(owner.extension)?.contributes.panels ?? [];
  const location = area === "right" ? "side" : "bottom";
  return owner.panels.flatMap((id) => {
    const panel = declared.find((p) => p.id === id && p.location === location);
    return panel
      ? [
          {
            id: (area === "right" ? sidePanelId : bottomPanelId)(owner.extension, id),
            extension: owner.extension,
            panel: id,
            title: panel.title,
          },
        ]
      : [];
  });
}

export function addSidePanel(
  side: { id: string; extension: string; panel: string; title: string },
  position?: AddPanelPositionOptions,
  inactive = true,
  api = state.dock,
  height?: number,
) {
  api?.addPanel({
    id: side.id,
    component: "extension-view",
    params: { extension: side.extension, panel: side.panel },
    title: side.title,
    ...(position && { position }),
    ...(height && { initialHeight: height }),
    inactive,
  });
}

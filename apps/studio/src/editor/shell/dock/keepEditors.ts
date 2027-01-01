import type { AddPanelPositionOptions, DockviewApi } from "dockview-react";
import { combinedViews, viewMode } from "../../scene/viewMode.ts";
import { activeWorkspace, currentWorkspace } from "../workspaces.ts";
import { TITLES } from "./panels.ts";
import { findPanel } from "./lookup.ts";
import { isBarView, state } from "./state.ts";
import { dockPanelAllowed, editorsKey, layoutKey, otherBuiltInDockKey } from "./views.ts";

// With Keep Open Editors the editor area belongs to the project, and a workspace only brings its
// bars, its panels, and whether Scene and Game are apart (ADR 0097).

export const keepsEditors = () => currentWorkspace().features.keepOpenEditors === true;

/** A panel that lives in a bar, even when it was dragged into the editor area. */
const isBarPanel = (id: string) => isBarView(id) || /^(?:side|bottom):/.test(id);

export interface ShownTabs {
  active: string | undefined;
  shown: string[];
}

/** The tab in front of each group, and the focused one. The one view counts as Scene while it edits. */
export function shownTabs(api: DockviewApi): ShownTabs {
  const oneView = !findPanel("scene") && viewMode.get() === "edit";
  const name = (id: string) => (id === "preview" && oneView ? "scene" : id);
  return {
    active: api.activePanel && name(api.activePanel.id),
    shown: api.groups.flatMap((g) => (g.activePanel ? [name(g.activePanel.id)] : [])),
  };
}

export function showAgain(api: DockviewApi, { active, shown }: ShownTabs) {
  const oneView = combinedViews();
  const find = (id: string) => api.getPanel(id === "scene" && oneView ? "preview" : id);
  for (const id of shown) {
    const panel = find(id);
    if (panel && panel.group.activePanel !== panel) panel.api.setActive();
  }
  if (active) find(active)?.api.setActive();
  if (!oneView) return;
  const view = [active, ...shown].find((id) => id === "scene" || id === "preview");
  if (view) viewMode.set(view === "scene" ? "edit" : "play");
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** The tabs of each group in a saved dock. */
function savedGroups(json: unknown): string[][] {
  const groups: string[][] = [];
  const add = (group: unknown) => {
    if (isObject(group) && Array.isArray(group.views))
      groups.push(group.views.filter((v): v is string => typeof v === "string"));
  };
  const walk = (node: unknown) => {
    if (!isObject(node)) return;
    if (Array.isArray(node.data)) node.data.forEach(walk);
    else add(node.data);
  };
  if (!isObject(json)) return groups;
  if (isObject(json.grid)) walk(json.grid.root);
  for (const kind of [json.floatingGroups, json.popoutGroups])
    if (Array.isArray(kind)) for (const item of kind) if (isObject(item)) add(item.data);
  return groups;
}

/** Beside the tabs it's grouped with in a saved layout, if one of them is open. */
function besideMates(
  api: DockviewApi,
  group: string[],
  id: string,
): AddPanelPositionOptions | undefined {
  const mate = group.map((m) => (m === id ? undefined : api.getPanel(m))).find((p) => !!p);
  if (!mate) return undefined;
  const open = new Set(mate.group.panels.map((p) => p.id));
  const index = group.slice(0, group.indexOf(id)).filter((m) => open.has(m)).length;
  return { referenceGroup: mate.group.id, direction: "within", index };
}

/** Swaps the bar panels in the editor area for the ones the workspace's layout has there. */
export function swapBarPanels(api: DockviewApi, layout: unknown) {
  const groups = savedGroups(layout);
  const panels = isObject(layout) && isObject(layout.panels) ? layout.panels : {};
  const wanted = groups.flat().filter(isBarPanel);
  for (const panel of api.panels)
    if (isBarPanel(panel.id) && !wanted.includes(panel.id)) api.removePanel(panel);
  for (const id of wanted) {
    const saved = panels[id];
    if (api.getPanel(id) || !isObject(saved) || typeof saved.contentComponent !== "string")
      continue;
    const beside = besideMates(
      api,
      groups.find((g) => g.includes(id))!,
      id,
    );
    api.addPanel({
      id,
      component: saved.contentComponent,
      ...(isObject(saved.params) && { params: saved.params }),
      title: typeof saved.title === "string" ? saved.title : id,
      ...(beside
        ? { position: beside }
        : api.panels.length > 0 && { position: { direction: "right" }, initialWidth: 320 }),
      inactive: true,
    });
  }
}

/** Puts Scene and Game apart or together without moving another tab. */
export function placeViews(api: DockviewApi, layout: unknown) {
  const scene = api.getPanel("scene");
  const game = api.getPanel("preview");
  if (combinedViews()) {
    if (!scene) return;
    if (!game)
      api.addPanel({
        id: "preview",
        component: "preview",
        title: TITLES.preview,
        position: {
          referenceGroup: scene.group.id,
          direction: "within",
          index: scene.group.panels.indexOf(scene),
        },
        inactive: true,
      });
    api.removePanel(scene);
  } else if (game && !findPanel("scene") && dockPanelAllowed("scene")) {
    const group = savedGroups(layout).find((g) => g.includes("scene"));
    const apart = group && !group.includes("preview");
    api.addPanel({
      id: "scene",
      component: "scene",
      title: TITLES.scene,
      position: (apart &&
        (besideMates(api, group, "scene") ?? {
          referencePanel: game.id,
          direction: "left",
        })) || {
        referenceGroup: game.group.id,
        direction: "within",
        index: game.group.panels.indexOf(game),
      },
      inactive: true,
    });
  }
}

interface KeptEditors {
  /** The workspace that was open, by its key. */
  workspace: string;
  dock: unknown;
}

/** Remembers the project's editor area, for the workspace it's opened in next. */
export function recordEditors() {
  // A lesson's project isn't opened in another workspace.
  if (!state.dock || currentWorkspace().kind === "project") return;
  const kept: KeptEditors = { workspace: currentWorkspace().key, dock: state.dock.toJSON() };
  try {
    localStorage.setItem(editorsKey(), JSON.stringify(kept));
  } catch {
    // The layout is a convenience; losing it is fine.
  }
}

export function readLayout(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

/** What the open workspace saved, or null when it starts from its preset. */
export function workspaceLayout(): unknown {
  const saved = activeWorkspace();
  if (!saved) return readLayout(layoutKey("dock"));
  return isObject(saved.dock) && saved.dock.grid ? saved.dock : null;
}

/** The editor area this project last had, when that isn't what the open workspace's `layout` has. */
export function editorsFromBefore(layout: unknown): unknown {
  if (!keepsEditors()) return null;
  const { key, kind } = currentWorkspace();
  const perProject = kind === "basic" || kind === "advanced";
  const kept = readLayout(editorsKey()) as KeptEditors | null;
  if (kept) return perProject && kept.workspace === key ? null : kept.dock;
  // Projects from before editors were remembered.
  return perProject && !layout ? readLayout(otherBuiltInDockKey()) : null;
}

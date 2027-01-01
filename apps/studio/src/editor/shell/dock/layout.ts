import { followIntent } from "../../scene/editIntent.ts";
import { createRequest } from "../../../extensions/requests.ts";
import type { DockviewApi } from "dockview-react";
import { store } from "../../../project/store.ts";
import { settleEdits } from "../../../project/pendingEdits.ts";
import { isAppProject } from "../../../project/appProject.ts";
import { Debouncer } from "@tanstack/pacer";
import { isMobileViewport, onMobileChange } from "../mobile.ts";
import {
  applySidebar,
  leftBar,
  resetSidebar,
  savedSidebar,
  showSidebar,
  startSidebar,
  type SideView,
} from "../../sidebar/sidebar.ts";
import { bottomBar, rightBar } from "../bar.ts";
import { activeWorkspace, currentWorkspace, updateActiveWorkspace } from "../workspaces.ts";
import { tearOffOnDrop } from "../windows.ts";
import {
  layoutKey,
  workspaceViews,
  ownedSidePanels,
  addSidePanel,
  dockPanelAllowed,
  projectChoicesKey,
} from "./views.ts";
import { forgetChoices } from "./choices.ts";
import { choosePanel } from "./panelChoices.ts";
import { scriptPanelId, scriptTitle, resolveScript, syncScriptTabs } from "./scripts.ts";
import { AREAS, findPanel } from "./lookup.ts";
import { keepEditorArea, guardCloses, oneOfEach, plainFloatDrops } from "./patches.ts";
import { TITLES, sceneClosed, showSide, showPanel, syncSceneView } from "./panels.ts";
import { getSetting, onSettingsChange } from "../../../settings.ts";
import {
  layoutKind,
  showsWelcome,
  sandboxMain,
  WELCOME,
  NEW_TAB,
  closeWelcome,
  syncWelcome,
  mergeTransitionTabs,
} from "./tabs.ts";
import { acceptMoves, watchWindows } from "./moves.ts";
import { barKey, fillBar, resetBars, startBars } from "./bars.ts";
import {
  editorsFromBefore,
  keepsEditors,
  placeViews,
  readLayout,
  recordEditors,
  showAgain,
  shownTabs,
  swapBarPanels,
  workspaceLayout,
  type ShownTabs,
} from "./keepEditors.ts";
import { bars, state, type LayoutPreset, BAR_NAMES } from "./state.ts";
import { recordStudioTabs, restoreStudioTabs } from "./studioTabs.ts";

function defaultPreset(): LayoutPreset {
  if (isMobileViewport()) return "mobile";
  const current = currentWorkspace();
  if (current.layout?.preset) return current.layout.preset;
  if (current.kind === "project") return "lesson";
  if (sandboxMain()) return "code";
  return isAppProject(store.state.project) ? "app" : "game";
}

const opensBars = (preset: LayoutPreset) => preset === "game" || preset === "app";

/** A game or app opening with no layout of its own yet, which starts with both side bars open. */
export function opensFresh() {
  if (isMobileViewport() || activeWorkspace() || showsWelcome()) return false;
  try {
    if (localStorage.getItem(layoutKey("dock"))) return false;
  } catch {}
  return opensBars(defaultPreset());
}

// Only Welcome (or a new tab) is open: nothing the person arranged would be lost.
const untouchedWelcome = () =>
  !!state.dock?.panels.every((p) => p.id === WELCOME.id || p.id.startsWith("empty:"));

/** Starting a template from Welcome lays the project out as a new one. */
function leftWelcome() {
  const preset = defaultPreset();
  applyPreset(preset);
  if (opensBars(preset) && workspaceViews().explorer) showSidebar("explorer");
}

/** A built-in or an extension's workspace as this project has it, opened or not; null if it never was. */
export function storedLayout(key: "basic" | "create" | `ext:${string}`) {
  const place = key.startsWith("ext:")
    ? `workspace:${key.slice("ext:".length)}`
    : `project:${store.state.workspace}${key === "basic" ? ":basic" : ""}`;
  const read = (part: string, dock = "") =>
    readLayout(`sprocket:layout:${part}:${place}${isMobileViewport() ? ":mobile" : ""}${dock}`);
  const dock = read("dock");
  if (!dock) return null;
  return {
    ...(dock as Record<string, unknown>),
    bars: Object.fromEntries(
      Object.entries({
        bottom: read("bottom"),
        right: read("right"),
        bottomDock: read("bottom", ":dock"),
        rightDock: read("right", ":dock"),
      }).filter(([, value]) => value !== null),
    ),
  };
}

/** The dock's layout with the bars' states, as a workspace saves it. */
export function layoutSnapshot() {
  if (!state.dock) return null;
  return {
    ...state.dock.toJSON(),
    bars: {
      bottom: bottomBar.saved(),
      right: rightBar.saved(),
      bottomDock: bars.bottom?.toJSON(),
      rightDock: bars.right?.toJSON(),
    },
  };
}

function applyLayout() {
  if (!state.dock) return;
  const json = workspaceLayout();
  if (!json || !loadLayout(state.dock, json)) applyPreset(defaultPreset());
  fillBars(json);
  syncSceneView();
}

/** Both bars' panels, and whether they're open when the layout says it. */
function fillBars(json: unknown) {
  const saved = (json as { bars?: Record<string, unknown> } | null)?.bars;
  if (saved?.bottom) bottomBar.apply(saved.bottom as ReturnType<typeof bottomBar.get>);
  if (saved?.right) rightBar.apply(saved.right as ReturnType<typeof rightBar.get>);
  for (const area of ["bottom", "right"] as const) {
    const api = bars[area];
    if (api) fillBar(area, api, saved?.[`${area}Dock`]);
  }
}

/** Lays out the workspace that `pick` makes the open one. */
export function changeWorkspace(pick: () => void) {
  const api = state.dock;
  if (!api) return pick();
  settleEdits();
  recordLayout(api);
  const was = shownTabs(api);
  state.switching = true;
  try {
    pick();
    startBars();
    if (keepsEditors()) keepEditors(api, was);
    else applyLayout();
    showAllowedSideView();
  } finally {
    state.switching = false;
  }
  recordLayout(api);
  followScript(api.activePanel?.id);
}

/** Brings the phone layout, or the desktop one, to a window that was resized into it. */
function followWindow(api: DockviewApi) {
  const phone = isMobileViewport();
  if (state.dock !== api || phone === state.phone) return;
  settleEdits();
  const was = shownTabs(api);
  state.phone = phone;
  state.switching = true;
  try {
    startBars();
    startSidebar(layoutKey("sidebar"), !phone && workspaceViews().explorer);
    applySidebar(savedSidebar());
    // A saved workspace has one layout, for any window.
    if (!activeWorkspace()) {
      applyLayout();
      showAgain(api, was);
    }
    showAllowedSideView();
  } finally {
    state.switching = false;
  }
  recordLayout(api);
  followScript(api.activePanel?.id);
}

/** Only the bars and panels change; the tabs stay mounted, with their scroll, undo, and selection. */
function keepEditors(api: DockviewApi, was: ShownTabs) {
  const layout = workspaceLayout();
  swapBarPanels(api, layout);
  pruneDisallowed(api);
  if (!layout) presetBars(defaultPreset());
  fillBars(layout);
  placeViews(api, layout);
  syncSceneView();
  showAgain(api, was);
}

/** Closes what the open workspace no longer allows, after it was edited. */
export function followWorkspaceEdit() {
  for (const api of AREAS()) pruneDisallowed(api);
  showAllowedSideView();
}

function showAllowedSideView() {
  const { sideViews } = workspaceViews();
  const side = savedSidebar();
  if (side.view.startsWith("ext:") || sideViews.includes(side.view as SideView)) return;
  if (sideViews[0]) applySidebar({ ...side, view: sideViews[0] });
}

function followScript(id: string | undefined) {
  if (!id?.startsWith("script:")) return;
  const script = id.slice("script:".length);
  if (store.state.activeScript !== script) store.setActiveScript(script);
}

/** Saves the editor area for the open workspace, and for the project. */
function recordLayout(api: DockviewApi) {
  recordEditors();
  if (activeWorkspace()) return updateActiveWorkspace(layoutSnapshot());
  try {
    localStorage.setItem(layoutKey("dock"), JSON.stringify(api.toJSON()));
  } catch {
    // The layout is a convenience; losing it is fine.
  }
}

export const activePanel = createRequest<string | null>(null);

/** The editor area's dock is mounted again (Strict Mode remounts without a new onReady). */
export function keepDock(api: DockviewApi) {
  state.dock = api;
}

/** Another project's editor is on its way. Until its dock is ready there is none: this one's panels are gone. */
export function detachDock(api: DockviewApi) {
  if (state.dock === api) state.dock = null;
}

export function attachDock(api: DockviewApi) {
  state.detach?.();
  state.dock = api;
  acceptMoves(api);
  watchWindows(api);
  tearOffOnDrop(api);
  oneOfEach(api);
  guardCloses(api);
  state.ownedMode = store.state.owner !== null;
  keepEditorArea(api);
  plainFloatDrops(api);
  state.phone = isMobileViewport();
  const layout = workspaceLayout();
  const before = editorsFromBefore(layout);
  if (before && loadLayout(api, before)) {
    const was = shownTabs(api);
    swapBarPanels(api, layout);
    pruneDisallowed(api);
    placeViews(api, layout);
    showAgain(api, was);
  } else if (!layout || !loadLayout(api, layout)) applyPreset(defaultPreset());
  for (const panel of api.panels) {
    if (panel.id.startsWith("empty:") && panel.title !== NEW_TAB) panel.api.setTitle(NEW_TAB);
    // Saved layouts keep the title they were saved with.
    for (const id of ["scene", "preview", "output"] as const)
      if (panel.id === id && panel.title !== TITLES[id]) panel.api.setTitle(TITLES[id]);
  }
  syncSceneView();
  activePanel.set(api.activePanel?.id ?? null);
  let workspace = store.state.workspace;
  const attachedTo = workspace;
  syncWelcome();
  if (state.previewFor === workspace) {
    state.previewFor = null;
    showPanel("scene");
  }
  let project = store.state.project;
  let kind = layoutKind();
  const unsubscribe = store.subscribe(() => {
    if (store.state.project !== project) {
      project = store.state.project;
      const was = kind;
      kind = layoutKind();
      const here = store.state.workspace === attachedTo;
      if (
        here &&
        was === "welcome" &&
        kind !== "welcome" &&
        untouchedWelcome() &&
        !activeWorkspace()
      )
        leftWelcome();
      const preview = findPanel("preview");
      if (preview && preview.title !== TITLES.preview) preview.api.setTitle(TITLES.preview);
      const scene = findPanel("scene");
      if (scene && scene.title !== TITLES.scene) scene.api.setTitle(TITLES.scene);
    }
    if (store.state.workspace === workspace) return;
    workspace = store.state.workspace;
    syncWelcome();
  });
  const stopEdits = store.onEdit(closeWelcome);
  const stopIntent = followIntent();
  let split = getSetting("editor.splitViews");
  const stopSettings = onSettingsChange(() => {
    if (getSetting("editor.splitViews") === split) return;
    split = getSetting("editor.splitViews");
    if (!state.switching) syncSceneView();
  });
  // Once the window settles, so a layout is measured in the room it gets.
  const fit = new Debouncer(() => followWindow(api), { wait: 150 });
  const stopWindow = onMobileChange(() => fit.maybeExecute());
  state.detach = () => {
    unsubscribe();
    stopEdits();
    stopIntent();
    stopSettings();
    stopWindow();
    fit.cancel();
  };
  api.onDidRemovePanel((panel) => panel.id === "scene" && sceneClosed());
  api.onDidMovePanel(({ panel }) => choosePanel(panel.id, "opened"));
  api.onDidActivePanelChange(({ panel }) => {
    activePanel.set(panel?.id ?? null);
    if (panel?.id.startsWith("script:") && !state.switching)
      store.setActiveScript(panel.id.slice("script:".length));
  });
  api.onDidLayoutChange(() => {
    // The next project's editor is on its way; this layout isn't its. Nor is it the phone's (or the
    // desktop's) while the window has just changed.
    if (store.state.workspace !== attachedTo || isMobileViewport() !== state.phone) return;
    recordStudioTabs();
    recordLayout(api);
  });
}

function loadLayout(api: DockviewApi, json: unknown) {
  try {
    api.fromJSON(json as Parameters<DockviewApi["fromJSON"]>[0]);
  } catch {
    api.clear();
    return false;
  }
  if (api.panels.length === 0) return false;
  // An extension's workspace always has its panels; a saved one has only what it was saved with.
  if (state.ownedMode && !activeWorkspace())
    for (const side of ownedSidePanels()) if (!findPanel(side.id)) showSide(side);
  mergeTransitionTabs(api);
  // Saved script tabs can belong to an older version of the project.
  syncScriptTabs();
  restoreStudioTabs(api);
  pruneDisallowed(api);
  return true;
}

/** Takes out panels the open workspace doesn't let open. */
export function pruneDisallowed(api: DockviewApi) {
  for (const panel of api.panels.filter((p) => !dockPanelAllowed(p.id))) api.removePanel(panel);
}

export function resetLayout() {
  const active = state.dock?.activePanel?.id;
  // A saved workspace keeps its layout itself; the preset below is saved into it.
  if (!activeWorkspace())
    try {
      localStorage.removeItem(layoutKey("dock"));
      for (const bar of BAR_NAMES) localStorage.removeItem(layoutKey(bar));
      for (const area of ["bottom", "right"] as const) localStorage.removeItem(barKey(area));
      for (const view of ["explorer", "scm", "extensions"])
        localStorage.removeItem(layoutKey(`sections:${view}`));
      forgetChoices(layoutKey("choices"));
      forgetChoices(projectChoicesKey(store.state.workspace));
    } catch {}
  // First, because the preset shares out the room that the bars leave.
  for (const bar of [leftBar, bottomBar, rightBar]) bar.resetSize();
  applyPreset(defaultPreset());
  if (active) state.dock?.getPanel(active)?.api.setActive();
  resetSidebar(workspaceViews().explorer);
}

/** Which bars a layout opens: phones and Focused keep them closed; extensions can hide them. */
function presetBars(preset: LayoutPreset) {
  const views = workspaceViews();
  const roomy = preset !== "mobile" && preset !== "focused";
  const kind = layoutKind();
  bottomBar.setOpen(kind === "stage" && preset !== "mobile" && views.output);
  rightBar.setOpen(
    kind === "files"
      ? preset !== "mobile" && views.output
      : kind === "stage" && roomy && (views.inspector || ownedSidePanels().length > 0),
  );
}

/** Shows Scene for a project that was just opened or started. */
export function presentScene(workspace = store.state.workspace) {
  if (state.dock && workspace === store.state.workspace) showPanel("scene");
  // Opening another project mounts a new editor (and dock) for it.
  else state.previewFor = workspace;
}

export function applyPreset(next: LayoutPreset) {
  buildPreset(next);
  if (state.dock) pruneDisallowed(state.dock);
  restoreStudioTabs();
  syncSceneView();
}

/** The room a preset gives Scene or Game beside the scripts, which a double-click on their border brings back. */
export function presetSize(ids: string[], axis: "width" | "height"): number | undefined {
  if (layoutKind() !== "stage") return undefined;
  const preset = defaultPreset();
  const has = (id: string) => ids.includes(id);
  if (preset === "code" || preset === "game") return undefined;
  if (preset === "app")
    return axis === "width" && has("preview") && !has("scene")
      ? Math.round((state.dock?.width ?? 0) * 0.4)
      : undefined;
  if (!has("scene")) return undefined;
  if (preset === "mobile") return axis === "height" ? Math.round(innerHeight * 0.45) : undefined;
  return axis === "width" ? 360 : undefined;
}

function buildPreset(next: LayoutPreset) {
  if (!state.dock) return;
  const scriptId = resolveScript(sandboxMain() ?? store.state.selectedId);
  state.dock.clear();
  const script = showsWelcome()
    ? WELCOME
    : {
        id: scriptPanelId(scriptId),
        component: "script",
        tabComponent: "script",
        params: { scriptId },
        title: scriptTitle(scriptId),
      };
  state.dock.addPanel(script);
  resetBars();
  presetBars(next);
  // Scene and Game come when there's something to show in them (`showPanel`).
  if (layoutKind() !== "stage") return;
  if (next === "code") return applyCodePreset(script.id);
  if (next === "game") return applyGamePreset(script.id);
  if (next === "app") return applyAppPreset(script.id);
  if (next === "mobile") return applyMobilePreset(script.id);
  // A lesson, Focused and Full: scripts beside a narrow Scene and Game.
  state.dock.addPanel({
    id: "scene",
    component: "scene",
    title: TITLES.scene,
    position: { referencePanel: script.id, direction: "right" },
  });
  addGame("scene");
  state.dock.getPanel("scene")?.group.api.setSize({ width: 360 });
  state.dock.getPanel(script.id)?.api.setActive();
}

// Game sits right after Scene in its group, behind it.
function addGame(scenePanel: string) {
  const group = state.dock?.getPanel(scenePanel)?.group;
  if (!state.dock || !group) return;
  state.dock.addPanel({
    id: "preview",
    component: "preview",
    title: TITLES.preview,
    position: { referenceGroup: group.id, direction: "within", index: group.panels.length },
    inactive: true,
  });
}

// Scripts first, with Scene and Game a tab away.
function applyCodePreset(scriptPanel: string, front = scriptPanel) {
  if (!state.dock) return;
  state.dock.addPanel({
    id: "scene",
    component: "scene",
    title: TITLES.scene,
    position: { referencePanel: scriptPanel, direction: "within", index: 0 },
    inactive: true,
  });
  state.dock.addPanel({
    id: "preview",
    component: "preview",
    title: TITLES.preview,
    position: { referencePanel: scriptPanel, direction: "within", index: 1 },
    inactive: true,
  });
  state.dock.getPanel(front)?.api.setActive();
}

// Like Godot: the Scene is the center, scripts a tab away, and Assets in front below.
function applyGamePreset(scriptPanel: string) {
  applyCodePreset(scriptPanel, scriptPanel === WELCOME.id ? scriptPanel : "scene");
  bars.bottom?.getPanel("assets")?.api.setActive();
}

// Apps run as you build them, so the page being edited sits beside the running app.
function applyAppPreset(scriptPanel: string) {
  if (!state.dock) return;
  state.dock.addPanel({
    id: "scene",
    component: "scene",
    title: TITLES.scene,
    position: { referencePanel: scriptPanel, direction: "within", index: 0 },
    inactive: true,
  });
  state.dock.addPanel({
    id: "preview",
    component: "preview",
    title: TITLES.preview,
    position: { referencePanel: scriptPanel, direction: "right" },
    inactive: true,
  });
  const width = state.dock.width;
  if (width > 0)
    state.dock.getPanel("preview")?.group.api.setSize({ width: Math.round(width * 0.4) });
  state.dock.getPanel(scriptPanel === WELCOME.id ? scriptPanel : "scene")?.api.setActive();
}

// Narrow screens stack the scripts over Scene and Game, full width.
function applyMobilePreset(scriptPanel: string) {
  if (!state.dock) return;
  state.dock.addPanel({
    id: "scene",
    component: "scene",
    title: TITLES.scene,
    position: { referencePanel: scriptPanel, direction: "below" },
    inactive: true,
  });
  addGame("scene");
  const within = { referencePanel: "scene", direction: "within" } as const;
  if (state.ownedMode) for (const side of ownedSidePanels()) addSidePanel(side, within);
  state.dock.getPanel("scene")?.api.setActive();
  state.dock.getPanel("scene")?.group.api.setSize({ height: Math.round(innerHeight * 0.45) });
  state.dock.getPanel(scriptPanel)?.api.setActive();
}

import { extensions, type PanelContribution } from "@sprocket/lang";
import { DEVTOOLS, DEVTOOLS_PANEL } from "../../../extensions/devtools/extension.ts";
import { showDevtoolsTab, tabOf } from "../../../extensions/devtools/tab.ts";
import { store } from "../../../project/store.ts";
import { previewTitle, projectSceneWord } from "../../../project/appProject.ts";
import { isMobileViewport } from "../mobile.ts";
import { showSidebar } from "../../sidebar/sidebar.ts";
import { sidePanelId, bottomPanelId, addSidePanel, dockPanelAllowed } from "./views.ts";
import { isEditorPanel, editorPosition, findPanel, reveal } from "./lookup.ts";
import { addEditorPanel, openContributedPanel } from "./tabs.ts";
import { combinedViews, viewMode, viewsSplit } from "../../scene/viewMode.ts";
import { choosePanel } from "./panelChoices.ts";
import { bars, state, type DockPanel, type BarArea, HOME, BAR_STATE, isBarView } from "./state.ts";

function bringForward(id: DockPanel) {
  const panel = findPanel(id);
  if (panel && !panel.api.isVisible) reveal(panel);
}

/** Shows Scene without taking focus from where it already shows. */
export function revealScene() {
  if (combinedViews()) {
    viewMode.set("edit");
    if (findPanel("preview")) bringForward("preview");
    else showPanel("preview");
  } else if (findPanel("scene")) bringForward("scene");
  else showPanel("scene");
}

/** Selects a node and brings the Inspector forward to show it. */
export function revealInspector(nodeId: string) {
  store.select(nodeId);
  showPanel("inspector");
}

/** Run shows Game: it opens it when `open`, else only brings it forward. */
export function showGame(open: boolean) {
  if (combinedViews()) {
    state.sceneBeforeRun = viewMode.get() === "edit";
    viewMode.set("play");
  } else {
    const scene = findPanel("scene");
    const game = findPanel("preview");
    state.sceneBeforeRun = !!scene?.api.isVisible && (!game || game.group === scene.group);
  }
  if (open) showPanel("preview");
  else bringForward("preview");
}

export function leaveGame() {
  if (combinedViews()) {
    if (state.sceneBeforeRun) viewMode.set("edit");
  } else {
    const scene = findPanel("scene");
    if (state.sceneBeforeRun && scene && !scene.api.isVisible) reveal(scene);
  }
  state.sceneBeforeRun = false;
}

/** One App or Game view edits and plays unless Settings splits them, so Scene's tab comes and goes. */
export function syncSceneView() {
  if (!state.dock) return;
  retitleViews();
  const scene = findPanel("scene");
  if (combinedViews()) {
    if (!scene) return;
    if (!findPanel("preview"))
      addEditorPanel({
        id: "preview",
        component: "preview",
        title: TITLES.preview,
        position: { referencePanel: scene.id, direction: "within" },
        inactive: !scene.api.isActive,
      });
    state.dock.removePanel(scene);
  } else if (!scene && findPanel("preview")) {
    showPanel("scene");
  }
}

function retitleViews() {
  const preview = findPanel("preview");
  if (preview && preview.title !== TITLES.preview) preview.api.setTitle(TITLES.preview);
}

/** Puts Scene in its own tab beside Game, to watch the scene while playing. */
export function splitViews() {
  if (!state.dock) return;
  viewsSplit.set(true);
  retitleViews();
  if (findPanel("scene")) return;
  const game = findPanel("preview");
  addEditorPanel({
    id: "scene",
    component: "scene",
    title: TITLES.scene,
    ...(game && { position: { referencePanel: game.id, direction: "left" } }),
    inactive: true,
  });
  viewMode.set("play");
}

/** Takes Scene back into the one App or Game view, showing Scene (edit) or the game (play). */
export function mergeViews(into: "edit" | "play" = "edit") {
  viewsSplit.set(false);
  syncSceneView();
  viewMode.set(into);
}

/** Closing Scene's tab while split from the toolbar merges them again. */
export function sceneClosed() {
  if (!viewsSplit.get()) return;
  queueMicrotask(() => {
    if (!findPanel("scene") && viewsSplit.get()) viewsSplit.set(false);
  });
}

export const TITLES: Record<DockPanel, string> = {
  get scene() {
    return projectSceneWord(store.state.project, { capital: true });
  },
  // The one tab that edits and plays is App in both; split out, it's App in an app and Game in a game.
  // Saved layouts take it on load, open tabs as the project or the split changes.
  get preview() {
    return combinedViews() ? "App" : previewTitle(store.state.project);
  },
  inspector: "Inspector",
  signals: "Signals",
  output: "Console",
  problems: "Problems",
  references: "References",
  assets: "Assets",
  peek: "Preview",
  mixer: "Mixer",
  animation: "Animation",
  debugger: "Debugger",
  history: "Undo History",
};

/** Bar panels open in the Secondary Side Bar or the bottom bar; phones, which hide the bars, stack them with Game. */
function showInBar(
  area: BarArea,
  side: { id: string; extension: string; panel: string; title: string },
) {
  if (!state.dock) return;
  const existing = findPanel(side.id);
  if (existing) return reveal(existing);
  if (!dockPanelAllowed(side.id)) return;
  if (!isMobileViewport()) {
    // A bar that isn't attached yet adds them itself when it fills.
    const api = bars[area];
    if (!api) return;
    BAR_STATE[area].show();
    return addSidePanel(side, undefined, false, api);
  }
  const partner = state.dock.panels.find(
    (p) =>
      p.id === "scene" ||
      p.id === "preview" ||
      p.id.startsWith("side:") ||
      p.id.startsWith("bottom:"),
  );
  addSidePanel(
    side,
    partner
      ? { referencePanel: partner.id, direction: "within" }
      : state.dock.panels.length > 0
        ? { direction: "right" }
        : undefined,
    false,
  );
}

export const showSide = (side: Parameters<typeof showInBar>[1]) => showInBar("right", side);

/** Opens an extension's panel where it asked to be: beside the scripts, in a bar, or with Game. */
export function revealContributedPanel(extension: string, panel: PanelContribution) {
  if (panel.location === "devtools") {
    const on = extensions().find((e) => e.id === DEVTOOLS);
    const home = on?.contributes.panels?.find((p) => p.id === DEVTOOLS_PANEL);
    if (!home) return;
    showDevtoolsTab(tabOf(extension, panel.id));
    return revealContributedPanel(DEVTOOLS, home);
  }
  if (panel.location === "bottom")
    return showInBar("bottom", {
      id: bottomPanelId(extension, panel.id),
      extension,
      panel: panel.id,
      title: panel.title,
    });
  if (panel.location === "activity") return showSidebar(`ext:${extension}:${panel.id}`);
  if (panel.location === "side")
    return showSide({
      id: sidePanelId(extension, panel.id),
      extension,
      panel: panel.id,
      title: panel.title,
    });
  if (dockPanelAllowed(`extview:${extension}:${panel.id}`))
    openContributedPanel(extension, panel.id, panel.title);
}

/** `by` is "studio" when it opens on its own, as on an error: that isn't the person's choice. */
export function showPanel(id: DockPanel, by: "person" | "studio" = "person") {
  if (!state.dock) return;
  if (id === "scene" && combinedViews()) {
    viewMode.set("edit");
    id = "preview";
  }
  if (by === "person" && dockPanelAllowed(id)) choosePanel(id, "opened");
  const existing = findPanel(id);
  if (existing) return reveal(existing);
  if (!dockPanelAllowed(id)) return;
  if (isBarView(id)) {
    const area = HOME[id];
    BAR_STATE[area].show();
    return bars[area]?.addPanel({ id, component: id, title: TITLES[id] });
  }
  if (id === "peek") {
    const position = editorPosition();
    return addEditorPanel({ id, component: id, title: TITLES[id], ...(position && { position }) });
  }
  // Scene and Game keep each other company.
  const pair = id === "scene" ? "preview" : id === "preview" ? "scene" : null;
  const partner =
    (pair && state.dock.getPanel(pair)) ||
    state.dock.panels.find((p) => p.id.startsWith("side:") || p.id.startsWith("bottom:"));
  const editor =
    state.dock.panels.find((p) => isEditorPanel(p.id))?.group ??
    state.dock.groups.find((g) => g.panels.length === 0);
  const position = partner
    ? {
        referencePanel: partner.id,
        direction: "within" as const,
        ...(id === "scene" && { index: partner.group.panels.indexOf(partner) }),
      }
    : editor
      ? { referenceGroup: editor.id, direction: "within" as const, index: 0 }
      : undefined;
  addEditorPanel({ id, component: id, title: TITLES[id], ...(position && { position }) });
}

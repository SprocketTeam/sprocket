import { showSetting } from "../../../settings/category.ts";
import type { SettingId } from "../../../settings.ts";
import type { AddPanelPositionOptions, DockviewApi } from "dockview-react";
import { hasMadeScenes, mainFile } from "../../../project/model.ts";
import { store } from "../../../project/store.ts";
import { getSetting } from "../../../settings.ts";
import type { DiffParams } from "../../panels/DiffPanel.tsx";
import type { TimelineDiffParams } from "../../panels/TimelineDiffPanel.tsx";
import type { SpriteEditorMode } from "../../panels/sprite/SpriteEditorPanel.tsx";
import { slicerImage } from "../../panels/slicer/slicerTarget.ts";
import { openScript } from "./scripts.ts";
import { pinnedByWorkspace } from "./patches.ts";
import { editorPosition, findPanel, focusedPanel, hasCloseButton, reveal } from "./lookup.ts";
import { state } from "./state.ts";

export const showsWelcome = () =>
  getSetting("editor.showWelcome") &&
  store.state.owner === null &&
  !hasMadeScenes(store.state.project) &&
  !store.state.project.files?.length;

/** A project of files and no scenes (a sandbox) opens on its main file. */
export const sandboxMain = () =>
  hasMadeScenes(store.state.project) ? undefined : mainFile(store.state.project)?.id;

/** What the editor area is built around: Welcome, a project of only files (like a Python one), or scenes. */
export const layoutKind = (): "welcome" | "files" | "stage" =>
  state.ownedMode ? "stage" : showsWelcome() ? "welcome" : sandboxMain() ? "files" : "stage";

export const WELCOME = { id: "welcome", component: "welcome", title: "Welcome" };

export function openWelcome() {
  if (!state.dock) return;
  const existing = state.dock.getPanel(WELCOME.id);
  if (existing) return existing.api.setActive();
  const position = editorPosition();
  addEditorPanel({ ...WELCOME, ...(position && { position }) });
}

export const NEW_TAB = "New Tab";

export type PanelOptions = Parameters<DockviewApi["addPanel"]>[0];

// A focused New Tab gives its place to whatever opens next.
export function addEditorPanel(options: PanelOptions) {
  const api = state.dock!;
  const active = api.activePanel;
  const blank = active?.id.startsWith("empty:") && active.group === api.activeGroup ? active : null;
  if (!blank) return api.addPanel(options);
  const { floating: _, ...docked } = options as PanelOptions & { floating?: unknown };
  const panel = api.addPanel({
    ...docked,
    position: {
      referenceGroup: blank.group.id,
      direction: "within",
      index: blank.group.panels.indexOf(blank),
    },
  } as PanelOptions);
  api.removePanel(blank);
  return panel;
}

/** Closes the focused tab; false when there's none. A panel's tab stays. */
export function closeActiveTab(): boolean | "stays" {
  const panel = focusedPanel();
  if (!panel) return false;
  if (!hasCloseButton(panel.id)) return "stays";
  panel.api.close();
  return true;
}

/** Closes the focused tab, also a panel's. */
export const closeFocusedPanel = () => focusedPanel()?.api.close();

/** The active tab, and the tabs beside it that a command may close. */
function closableTabs() {
  const active = state.dock?.activePanel;
  const all = active?.group.panels ?? [];
  const at = active ? all.indexOf(active) : -1;
  const may = (id: string) => !pinnedByWorkspace(id);
  return {
    others: all.filter((p, i) => i !== at && may(p.id)),
    right: all.filter((p, i) => i > at && may(p.id)),
    all: all.filter((p) => may(p.id)),
  };
}

export type TabsToClose = keyof ReturnType<typeof closableTabs>;

export const canCloseTabs = (which: TabsToClose) => closableTabs()[which].length > 0;

export function closeTabs(which: TabsToClose) {
  for (const panel of closableTabs()[which]) panel.api.close();
}

/** Moves the active tab into a new group on its right. */
export function splitActiveTab() {
  const panel = state.dock?.activePanel;
  if (panel && canCycleTabs()) panel.api.moveTo({ group: panel.group, position: "right" });
}

export const canCycleTabs = () => (state.dock?.activeGroup?.panels.length ?? 0) > 1;

/** Shows the next or previous tab in the active group, wrapping around. */
export function cycleTab(by: 1 | -1) {
  const group = state.dock?.activeGroup;
  if (!group || group.panels.length < 2) return;
  const at = group.activePanel ? group.panels.indexOf(group.activePanel) : -1;
  group.panels[(at + by + group.panels.length) % group.panels.length]?.api.setActive();
}

export function openEmpty(groupId?: string) {
  if (!state.dock) return;
  let n = 1;
  while (state.dock.getPanel(`empty:${n}`)) n++;
  const group = (groupId && state.dock.getGroup(groupId)) || state.dock.activeGroup;
  const position: AddPanelPositionOptions | undefined = group
    ? { referenceGroup: group.id, direction: "within" }
    : editorPosition();
  state.dock.addPanel({
    id: `empty:${n}`,
    component: "empty",
    title: NEW_TAB,
    ...(position && { position }),
  });
}

export function closeWelcome() {
  const panel = state.dock?.getPanel(WELCOME.id);
  if (panel) state.dock!.removePanel(panel);
}

export function syncWelcome() {
  if (showsWelcome()) return openWelcome();
  closeWelcome();
  const main = sandboxMain();
  if (main) openScript(main);
}

export function openExtension(id: string, title: string) {
  if (!state.dock) return;
  const panelId = `extension:${id}`;
  const existing = findPanel(panelId);
  if (existing) return reveal(existing);
  const position = editorPosition();
  addEditorPanel({
    id: panelId,
    component: "extension",
    params: { id },
    title,
    ...(position && { position }),
  });
}

export function openContributedPanel(extension: string, panel: string, title: string) {
  if (!state.dock) return;
  const panelId = `extview:${extension}:${panel}`;
  const existing = findPanel(panelId);
  if (existing) return reveal(existing);
  const position = editorPosition();
  addEditorPanel({
    id: panelId,
    component: "extension-view",
    params: { extension, panel },
    title,
    ...(position && { position }),
  });
}

export const settingsActive = () => state.dock?.activePanel?.id === "settings";

export function openSettings() {
  if (!state.dock) return;
  const existing = findPanel("settings");
  if (existing) return reveal(existing);
  const position = editorPosition();
  addEditorPanel({
    id: "settings",
    component: "settings",
    title: "Settings",
    ...(position && { position }),
  });
}

export function openSetting(id: SettingId) {
  showSetting(id);
  openSettings();
}

export function openDiff(params: DiffParams, title: string) {
  if (!state.dock) return;
  const id = `diff:${params.id}:${params.kind}:${params.from ?? "none"}:${params.to}`;
  const existing = state.dock.getPanel(id);
  if (existing) return existing.api.setActive();
  const position = editorPosition();
  addEditorPanel({
    id,
    component: "diff",
    params,
    title,
    ...(position && { position }),
  });
}

export const transitionsActive = () => state.dock?.activePanel?.id === "transitions";

/** The Transitions tab: one tab, editing the transition of whatever is selected. */
export function openTransition() {
  if (!state.dock) return;
  const existing = findPanel("transitions");
  if (existing) return reveal(existing);
  const position = editorPosition();
  addEditorPanel({
    id: "transitions",
    component: "transition",
    title: "Transitions",
    ...(position && { position }),
  });
}

// Layouts saved when each transition had its own tab get the one Transitions tab in their place.
export function mergeTransitionTabs(api: DockviewApi) {
  const old = api.panels.filter((p) => p.id.startsWith("transition:"));
  if (!old.length) return;
  if (!api.getPanel("transitions"))
    api.addPanel({
      id: "transitions",
      component: "transition",
      title: "Transitions",
      position: { referencePanel: old[0]!.id, direction: "within" },
      inactive: !old.some((p) => p.api.isActive),
    });
  for (const panel of old) api.removePanel(panel);
}

export function openTimelineDiff(params: TimelineDiffParams, title: string) {
  if (!state.dock) return;
  const existing = state.dock.getPanel("diff:timeline");
  if (existing) {
    existing.api.updateParameters(params);
    existing.api.setTitle(title);
    return existing.api.setActive();
  }
  const position = editorPosition();
  addEditorPanel({
    id: "diff:timeline",
    component: "timeline-diff",
    params,
    title,
    ...(position && { position }),
  });
}

/** The Slicer, cutting this image (or what's selected) into frames. */
export function openSlicer(assetId?: string) {
  if (!state.dock) return;
  if (assetId) slicerImage.set(assetId);
  const existing = findPanel("slicer");
  if (existing) return reveal(existing);
  const position = editorPosition();
  addEditorPanel({
    id: "slicer",
    component: "slicer",
    title: "Slicer",
    ...(position && { position }),
  });
}

/** The Sprite Editor, drawing on this image (or what's selected) in Bitmap or Vector. */
export function openSpriteEditor(assetId?: string, mode?: SpriteEditorMode) {
  if (!state.dock) return;
  if (assetId) slicerImage.set(assetId);
  const existing = findPanel("sprite-editor");
  if (existing) {
    if (mode) existing.api.updateParameters({ mode });
    return reveal(existing);
  }
  const position = editorPosition();
  addEditorPanel({
    id: "sprite-editor",
    component: "sprite-editor",
    params: mode ? { mode } : {},
    title: "Sprite Editor",
    ...(position && { position }),
  });
}

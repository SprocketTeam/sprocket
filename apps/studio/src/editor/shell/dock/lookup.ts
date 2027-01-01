import type { AddPanelPositionOptions, DockviewApi, IDockviewPanel } from "dockview-react";
import { dockPanelName } from "./views.ts";
import { bars, state, type BarArea, BAR_STATE } from "./state.ts";

const EDITOR_PREFIXES = [
  "script:",
  "diff:",
  "extension:",
  "extview:",
  "settings",
  "welcome",
  "empty:",
];

export const isEditorPanel = (id: string) => EDITOR_PREFIXES.some((p) => id.startsWith(p));

// Panels that open to show something picked elsewhere, so they close like a file.
const SHOWS_PICKED = new Set(["peek", "references"]);

/** Whether a tab has a close button: files and pages do. Panels close from the tab's menu. */
export const hasCloseButton = (id: string) =>
  isEditorPanel(id) || SHOWS_PICKED.has(id) || dockPanelName(id) === null;

/** The focused group when it's a floating or popped-out window. */
export function focusedWindowGroup() {
  const group = state.dock?.activeGroup;
  return group && group.api.location.type !== "grid" ? group : undefined;
}

export function editorPosition(): AddPanelPositionOptions | undefined {
  if (!state.dock) return;
  const window = focusedWindowGroup();
  if (window) return { referenceGroup: window.id, direction: "within" };
  const editors = state.dock.panels.filter((p) => isEditorPanel(p.id));
  const sibling = editors.find((p) => p.group.api.location.type === "grid") ?? editors[0];
  if (sibling) return { referencePanel: sibling.id, direction: "within" };
  const empty = state.dock.groups.find((g) => g.panels.length === 0);
  if (empty) return { referenceGroup: empty.id, direction: "within" };
  const preview = state.dock.getPanel("scene") ?? state.dock.getPanel("preview");
  if (preview && !state.ownedMode) return { referencePanel: preview.id, direction: "within" };
  if (state.dock.panels.length > 0) return { direction: "left" };
}

export function currentDock() {
  return state.dock;
}

/** The shown tab of the area in use (`trackDockFocus`), or the editor area's when that's the side bar. */
export function focusedPanel() {
  const used = (api: DockviewApi) =>
    api.groups.some((g) =>
      g.element.closest(".dv-dockview, .sp-float-layer")?.hasAttribute("data-active"),
    );
  return (AREAS().find(used) ?? state.dock)?.activePanel;
}

export const dockApis = () => ({ main: state.dock, bottom: bars.bottom, right: bars.right });

export const AREAS = () =>
  [state.dock, bars.bottom, bars.right].filter((a): a is DockviewApi => !!a);

export function findPanel(id: string) {
  for (const api of AREAS()) {
    const panel = api.getPanel(id);
    if (panel) return panel;
  }
}

function areaOf(panel: IDockviewPanel): BarArea | undefined {
  return (Object.keys(bars) as BarArea[]).find((a) => bars[a]?.getPanel(panel.id) === panel);
}

/** Shows a panel wherever it is, opening its bar first if it's in a closed one. */
export function reveal(panel: IDockviewPanel) {
  const area = areaOf(panel);
  if (area) BAR_STATE[area].show();
  panel.api.setActive();
}

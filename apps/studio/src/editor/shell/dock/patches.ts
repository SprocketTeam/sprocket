import { guardedClose } from "../closeGuard.ts";
import { rememberClosed } from "../recentlyClosed.ts";
import type { DockviewApi, IDockviewPanel } from "dockview-react";
import { isEditorPanel } from "./lookup.ts";
import { currentWorkspace } from "../workspaces.ts";
import { choosePanel } from "./panelChoices.ts";
import { dockPanelName } from "./views.ts";

/** A locked workspace keeps its panels; script tabs and the like still close. */
export const pinnedByWorkspace = (id: string) =>
  currentWorkspace().locked && !isEditorPanel(id) && dockPanelName(id) !== null;

// Like VS Code, closing the last file leaves an empty editor area instead of handing the
// space to whatever is below. dockview has no hook for this, so wrap its removePanel.
export function keepEditorArea(api: DockviewApi) {
  const component = dockComponent<Removable>(api);
  const remove = component.removePanel.bind(component);
  component.removePanel = (panel, options) => {
    const lastFile =
      options?.removeEmptyGroup === undefined &&
      isEditorPanel(panel.id) &&
      panel.group.api.location.type === "grid" &&
      panel.group.panels.length === 1 &&
      !api.panels.some((p) => p !== panel && isEditorPanel(p.id));
    return remove(panel, lastFile ? { ...options, removeEmptyGroup: false } : options);
  };
}

// Every close by the user goes through the panel's own close, so that's where a tab with changes asks first.
export function guardCloses(api: DockviewApi) {
  const guard = (panel: IDockviewPanel) => {
    const close = panel.api.close.bind(panel.api);
    panel.api.close = () => {
      if (pinnedByWorkspace(panel.id)) return;
      guardedClose(panel.id, () => {
        rememberClosed(panel, api);
        choosePanel(panel.id, "closed");
        close();
      });
    };
  };
  api.panels.forEach(guard);
  api.onDidAddPanel(guard);
}

// dockview doesn't stop a second panel with the same id; it gets no tab and closing the
// active panel then throws "invalid location". Hand back the one already there.
export function oneOfEach(api: DockviewApi) {
  const component = dockComponent<Addable>(api);
  const add = component.addPanel.bind(component);
  component.addPanel = (options) => {
    const existing = api.getPanel(options.id);
    if (!existing) return add(options);
    if (!options.inactive) existing.api.setActive();
    return existing;
  };
}

// The dock behind the api, which dockview keeps private; the caller names the part it patches.
function dockComponent<T>(api: DockviewApi): T {
  return Reflect.get(api, "component");
}

interface Addable {
  addPanel(options: Parameters<DockviewApi["addPanel"]>[0]): IDockviewPanel;
}

interface Removable {
  removePanel(panel: IDockviewPanel, options?: { removeEmptyGroup?: boolean }): void;
}

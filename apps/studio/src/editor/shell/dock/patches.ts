import { guardedClose } from "../closeGuard.ts";
import { rememberClosed } from "../recentlyClosed.ts";
import type { DockviewApi, DockviewGroupPanel, IDockviewPanel } from "dockview-react";
import { isEditorPanel } from "./lookup.ts";
import { currentWorkspace } from "../workspaces.ts";
import { choosePanel } from "./panelChoices.ts";
import { dockPanelName } from "./views.ts";

/** A locked workspace keeps its panels; script tabs and the like still close. */
export const pinnedByWorkspace = (id: string) =>
  currentWorkspace().locked && !isEditorPanel(id) && dockPanelName(id) !== null;

const inGrid = (group: DockviewGroupPanel) => group.api.location.type === "grid";

/** The group these panels would leave empty, when they're the last files in the editor area. */
function lastFiles(api: DockviewApi, leaving: readonly IDockviewPanel[]) {
  const group = leaving[0]?.group;
  if (!group || !inGrid(group) || group.panels.length !== leaving.length) return undefined;
  if (!leaving.some((p) => isEditorPanel(p.id))) return undefined;
  const others = api.panels.some(
    (p) => !leaving.includes(p) && isEditorPanel(p.id) && inGrid(p.group),
  );
  return others ? undefined : group;
}

const panelsOf = (item: IDockviewPanel | DockviewGroupPanel) =>
  "group" in item ? [item] : [...item.panels];

// Like VS Code, closing the last file or moving it to a window leaves an empty editor area instead
// of handing the space to whatever is below. dockview has no hook for this, so wrap its methods.
export function keepEditorArea(api: DockviewApi) {
  const component = dockComponent<Movable>(api);
  const remove = component.removePanel.bind(component);
  component.removePanel = (panel, options) => {
    const last = options?.removeEmptyGroup === undefined && lastFiles(api, [panel]);
    return remove(panel, last ? { ...options, removeEmptyGroup: false } : options);
  };

  // dockview moves the group itself, so an empty one takes its place first.
  const leaveEmpty = (leaving: readonly IDockviewPanel[], move: () => void) => {
    const group = lastFiles(api, leaving);
    if (!group) return move();
    const { width, height } = group.api;
    const empty = api.addGroup({ referenceGroup: group, direction: "right", skipSetActive: true });
    move();
    empty.api.setSize({ width, height });
  };
  const moveTo = component.moveGroupOrPanel.bind(component);
  component.moveGroupOrPanel = (options) => {
    const { groupId, panelId, tabGroupId } = options.from;
    const from = api.getGroup(groupId);
    if (!from || tabGroupId || inGrid(options.to.group)) return moveTo(options);
    leaveEmpty(
      from.panels.filter((p) => panelId === undefined || p.id === panelId),
      () => moveTo(options),
    );
  };
  const float = component.addFloatingGroup.bind(component);
  component.addFloatingGroup = (item, options) =>
    leaveEmpty(panelsOf(item), () => float(item, options));
  const popOut = component.addPopoutGroup.bind(component);
  component.addPopoutGroup = async (item, options) => {
    const group = lastFiles(api, panelsOf(item));
    const opened = await popOut(item, options);
    // dockview hides the group the window came from, and fills it again when the window closes.
    if (opened && group && !group.panels.length && api.groups.includes(group))
      group.api.setVisible(true);
    return opened;
  };
}

/**
 * Floating groups show where a tab goes the way docked ones do. dockview draws theirs in a layer of
 * its own, which doesn't say whether a drop is beside a tab, so it can't be the thin line.
 */
export function plainFloatDrops(api: DockviewApi) {
  dockComponent<FloatDrops>(api).floatingDropTargetContainer.disabled = true;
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

interface FloatDrops {
  floatingDropTargetContainer: { disabled: boolean };
}

interface Movable {
  removePanel(panel: IDockviewPanel, options?: { removeEmptyGroup?: boolean }): void;
  moveGroupOrPanel(options: {
    from: { groupId: string; panelId?: string; tabGroupId?: string };
    to: { group: DockviewGroupPanel };
  }): void;
  addFloatingGroup: DockviewApi["addFloatingGroup"];
  addPopoutGroup: DockviewApi["addPopoutGroup"];
}

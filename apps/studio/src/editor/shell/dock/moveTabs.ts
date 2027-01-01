import type { DockviewGroupPanel, IDockviewPanel } from "dockview-react";
import { AREAS, focusedPanel } from "./lookup.ts";
import { transfer } from "./moves.ts";

/** Every group on screen, in every area and window, from the left and then from the top. */
function shownGroups() {
  const at = (group: DockviewGroupPanel) => group.element.getBoundingClientRect();
  return AREAS()
    .flatMap((api) => api.groups)
    .filter((group) => at(group).width > 1 && at(group).height > 1)
    .sort((a, b) => at(a).left - at(b).left || at(a).top - at(b).top);
}

/** The tab keeps the keyboard when it had it, so it can be moved again. */
function keepingFocus(panel: IDockviewPanel, move: () => IDockviewPanel) {
  const had = !!panel.group.element.ownerDocument.activeElement?.closest(".dv-tab");
  const moved = move();
  if (had) moved.group.element.querySelector<HTMLElement>(".dv-active-tab")?.focus();
}

export function canMoveTab(by: 1 | -1) {
  const panel = focusedPanel();
  const tabs = panel?.group.panels ?? [];
  return !!panel && !!tabs[tabs.indexOf(panel) + by];
}

/** Moves the focused tab past the one beside it. */
export function moveTab(by: 1 | -1) {
  const panel = focusedPanel();
  if (!panel || !canMoveTab(by)) return;
  keepingFocus(panel, () => {
    const { group } = panel;
    panel.api.moveTo({ group, position: "center", index: group.panels.indexOf(panel) + by });
    return panel;
  });
}

export const canMoveTabToGroup = () => !!focusedPanel() && shownGroups().length > 1;

/** Moves the focused tab to the end of the next or previous group's tabs, wrapping around. */
export function moveTabToGroup(by: 1 | -1) {
  const panel = focusedPanel();
  const groups = shownGroups();
  const at = panel ? groups.findIndex((g) => g.id === panel.group.id && g === panel.group) : -1;
  if (!panel || at < 0 || groups.length < 2) return;
  const group = groups[(at + by + groups.length) % groups.length]!;
  const home = (g: DockviewGroupPanel) => AREAS().find((api) => api.groups.includes(g))!;
  const [from, to] = [home(panel.group), home(group)];
  keepingFocus(panel, () => {
    if (from !== to)
      return transfer(from, panel, to, {
        position: { referenceGroup: group.id, direction: "within" },
      });
    panel.api.moveTo({ group, position: "center" });
    return panel;
  });
}

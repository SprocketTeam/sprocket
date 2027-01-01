import type { DockviewApi, IDockviewPanel } from "dockview-react";
import { createRequest } from "../../../extensions/requests.ts";

/** Tabs of one group picked with Shift or Command, to drag or close together. */
export const pickedTabs = createRequest<readonly string[]>([]);

let anchor: string | null = null;

const ordered = (panel: IDockviewPanel, ids: readonly string[]) =>
  panel.group.panels.map((p) => p.id).filter((id) => ids.includes(id));

/** What a click on a tab picks: Shift takes the tabs up to the last one clicked, and Command or Control one more. */
export function pickTab(
  panel: IDockviewPanel,
  e: Pick<MouseEvent, "shiftKey" | "metaKey" | "ctrlKey">,
) {
  const { id } = panel;
  const all = panel.group.panels.map((p) => p.id);
  const from = all.indexOf(anchor ?? "");
  if (e.shiftKey && from >= 0) {
    const to = all.indexOf(id);
    pickedTabs.set(all.slice(Math.min(from, to), Math.max(from, to) + 1));
    return;
  }
  if ((e.metaKey || e.ctrlKey) && from >= 0) {
    const now = ordered(panel, pickedTabs.get().length ? pickedTabs.get() : [all[from]!]);
    pickedTabs.set(now.includes(id) ? now.filter((other) => other !== id) : [...now, id]);
  } else if (pickedTabs.get().length) pickedTabs.set([]);
  anchor = id;
}

/** The tabs an action on this one is for: all the picked ones when it's one of them. */
export function tabsWith(panel: IDockviewPanel): IDockviewPanel[] {
  const ids = ordered(panel, pickedTabs.get());
  if (ids.length < 2 || !ids.includes(panel.id)) return [panel];
  return panel.group.panels.filter((p) => ids.includes(p.id));
}

/** Puts panels beside one that just moved, in their old order. */
export function gather(moved: IDockviewPanel, tabs: readonly IDockviewPanel[]) {
  const at = tabs.indexOf(moved);
  tabs.forEach((panel, i) => {
    if (i === at) return;
    const rest = moved.group.panels.filter((p) => p !== panel);
    const index = i < at ? rest.indexOf(moved) : rest.indexOf(tabs[i - 1]!) + 1;
    panel.api.moveTo({ group: moved.group, position: "center", index, skipSetActive: true });
  });
  moved.api.setActive();
}

let dragged: IDockviewPanel[] = [];

/** The tabs that came with the one being dropped, and nothing after that. */
export function takeDragged(panel: IDockviewPanel) {
  const tabs = dragged.includes(panel) ? dragged : [panel];
  dragged = [];
  return tabs;
}

/** Brings the other picked tabs along when one of them is dragged. */
export function dragPickedTabs(api: DockviewApi) {
  api.onWillDragPanel(({ panel, nativeEvent }) => {
    dragged = tabsWith(panel);
    const page = (nativeEvent.target as Node | null)?.ownerDocument;
    const end = () => {
      page?.removeEventListener("dragend", end, true);
      page?.removeEventListener("pointerup", end, true);
      setTimeout(() => (dragged = []));
    };
    page?.addEventListener("dragend", end, true);
    page?.addEventListener("pointerup", end, true);
  });
  api.onDidMovePanel(({ panel }) => {
    const tabs = takeDragged(panel);
    if (tabs.length > 1) gather(panel, tabs);
  });
}

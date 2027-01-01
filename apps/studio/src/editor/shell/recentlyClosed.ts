import type { DockviewApi, IDockviewPanel } from "dockview-react";
import { useSyncExternalStore } from "react";
import { emit } from "../../listeners.ts";
import { findScript, locateNode } from "../../project/model.ts";
import { store } from "../../project/store.ts";
import { choosePanel, dockApis, editorPosition } from "./dock/dock.ts";
import { dropClosed, pushClosed, type ClosedTab } from "./closedHistory.ts";

export type { ClosedTab };

type Panel = Parameters<DockviewApi["addPanel"]>[0];

let list: ClosedTab[] = [];
const listeners = new Set<() => void>();

function set(next: ClosedTab[]) {
  list = next;
  emit(listeners);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const closedTabs = () => list;
export const useClosedTabs = () => useSyncExternalStore(subscribe, closedTabs, closedTabs);

export function rememberClosed(panel: IDockviewPanel, api: DockviewApi) {
  const { main, bottom, right } = dockApis();
  const area = api === bottom ? "bottom" : api === right ? "right" : "main";
  // A blank New Tab has nothing to bring back.
  if (panel.id.startsWith("empty:")) return;
  if (api !== main && api !== bottom && api !== right) return;
  const { contentComponent, tabComponent, params, title } = panel.toJSON();
  if (!contentComponent) return;
  set(
    pushClosed(list, {
      id: panel.id,
      component: contentComponent,
      ...(tabComponent && { tabComponent }),
      ...(params && { params }),
      title: title ?? panel.title ?? panel.id,
      area,
      groupId: panel.group.id,
      index: panel.group.panels.indexOf(panel),
    }),
  );
}

export function closedKind(entry: ClosedTab) {
  if (entry.id.startsWith("script:")) return "Script";
  if (entry.id === "settings") return "Settings";
  if (entry.id.startsWith("extension:") || entry.id.startsWith("extview:")) return "Extension";
  return entry.area === "main" ? "Panel" : "Side bar";
}

function stillExists(entry: ClosedTab) {
  if (!entry.id.startsWith("script:")) return true;
  const id = entry.id.slice("script:".length);
  const { project } = store.state;
  return !!findScript(project, id) || !!locateNode(project, id);
}

function isOpen(id: string) {
  const { main, bottom, right } = dockApis();
  return [main, bottom, right].some((a) => a?.getPanel(id));
}

/** Puts the tab back; false when it can't (its script is gone, or the dock isn't up). */
export function reopenTab(entry: ClosedTab): boolean {
  set(dropClosed(list, entry.id));
  const apis = dockApis();
  const api = (entry.area === "main" ? apis.main : apis[entry.area]) ?? apis.main;
  if (!api) return false;
  if (stillExists(entry)) choosePanel(entry.id, "opened");
  const open = [apis.main, apis.bottom, apis.right].find((a) => a?.getPanel(entry.id));
  if (open) {
    open.getPanel(entry.id)!.api.setActive();
    return true;
  }
  if (!stillExists(entry)) return false;
  const group = api.groups.find((g) => g.id === entry.groupId);
  const position: Panel["position"] = group
    ? {
        referenceGroup: group.id,
        direction: "within",
        index: Math.min(entry.index, group.panels.length),
      }
    : api === apis.main
      ? editorPosition()
      : undefined;
  const panel = api.addPanel({
    id: entry.id,
    component: entry.component,
    ...(entry.tabComponent && { tabComponent: entry.tabComponent }),
    ...(entry.params && { params: entry.params }),
    title: entry.title,
    ...(position && { position }),
  } as Panel);
  panel.api.setActive();
  return true;
}

/** Reopens the most recently closed tab that can still come back. */
export function reopenClosedTab(): boolean {
  const entries = list;
  for (const entry of entries) {
    if (isOpen(entry.id)) {
      set(dropClosed(list, entry.id));
      continue;
    }
    if (reopenTab(entry)) return true;
  }
  return false;
}

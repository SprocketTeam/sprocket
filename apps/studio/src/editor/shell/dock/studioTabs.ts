import type { DockviewApi } from "dockview-react";
import { getSetting, onSettingsChange } from "../../../settings.ts";
import { AREAS, editorPosition } from "./lookup.ts";
import { state } from "./state.ts";

// Tabs that aren't about the project, like Settings, can follow you from project to project.
interface StudioTab {
  id: string;
  title: string;
}

const KEY = "sprocket:layout:studio-tabs";

export const isStudioTab = (id: string) => id === "settings" || id.startsWith("extension:");

const keepsStudioTabs = () => getSetting("editor.keepStudioTabs");

function saved(): StudioTab[] | null {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!Array.isArray(list)) return null;
    return list.filter(
      (t): t is StudioTab =>
        typeof t?.id === "string" && isStudioTab(t.id) && typeof t.title === "string",
    );
  } catch {
    return null;
  }
}

function panelFor({ id, title }: StudioTab) {
  if (id === "settings") return { id, component: "settings", title };
  return { id, component: "extension", params: { id: id.slice("extension:".length) }, title };
}

let last: string | null = null;

/** Remembers the open studio tabs, for the next project or the next start. */
export function recordStudioTabs() {
  if (!keepsStudioTabs()) return;
  const tabs = AREAS()
    .flatMap((api) => api.panels)
    .filter((p) => isStudioTab(p.id))
    .map((p) => ({ id: p.id, title: p.title ?? p.id }));
  const json = JSON.stringify(tabs);
  if (json === last) return;
  last = json;
  try {
    localStorage.setItem(KEY, json);
  } catch {
    // Kept for this session only.
  }
}

// Turning the setting on remembers what's open now.
const stopWatching = onSettingsChange(recordStudioTabs);
import.meta.hot?.dispose(stopWatching);

/** Puts the remembered studio tabs into a layout that was just loaded, and only those; bars only lose theirs. */
export function restoreStudioTabs(api: DockviewApi | null = state.dock) {
  if (!api || !keepsStudioTabs()) return;
  const tabs = saved();
  // Nothing remembered yet: what the layout has is kept and remembered from now on.
  if (!tabs) return;
  const wanted = new Set(tabs.map((t) => t.id));
  for (const panel of api.panels)
    if (isStudioTab(panel.id) && !wanted.has(panel.id)) api.removePanel(panel);
  if (api !== state.dock) return;
  for (const tab of tabs) {
    if (api.getPanel(tab.id)) continue;
    const position = editorPosition();
    api.addPanel({ ...panelFor(tab), ...(position && { position }), inactive: true });
  }
}

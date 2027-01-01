import { crashPanel } from "../errors/devCrash.ts";
import { currentDock } from "../editor/shell/dock/dock.ts";
import type { QuickPickItem } from "../editor/shell/quickPick.ts";

export function crashTargets(query: string): QuickPickItem[] {
  const q = query.trim().toLowerCase();
  const item = (id: string, label: string, detail?: string): QuickPickItem => ({
    id,
    label,
    detail,
    run: () => crashPanel(id),
  });
  const panels = (currentDock()?.panels ?? []).flatMap((p) => {
    const scriptId = (p.params as { scriptId?: string } | undefined)?.scriptId;
    return [
      item(p.id, p.title ?? p.id, "Dock panel"),
      ...(scriptId
        ? [item(`canvas:${scriptId}`, `${p.title ?? p.id} blocks`, "Block canvas")]
        : []),
    ];
  });
  const all: QuickPickItem[] = [
    ...panels,
    item("preview:app", "Game app", "Inside the Game panel"),
    item("Explorer", "Explorer", "Side bar"),
    item("Search", "Search", "Side bar"),
    item("Source Control", "Source Control", "Side bar"),
    item("Extensions", "Extensions", "Side bar"),
    item("titlebar", "Title bar"),
    item("activitybar", "Activity bar"),
    item("statusbar", "Status bar"),
    item("workbench", "Editor area", "The whole dock and side bar"),
    {
      id: "dev.throwHandler",
      label: "Error in an event handler",
      detail: "Not caught by a boundary",
      run: () =>
        setTimeout(() => {
          throw new Error("Crash Panel: error in an event handler");
        }),
    },
    {
      id: "dev.reject",
      label: "Unhandled promise rejection",
      detail: "Not caught by a boundary",
      run: () => void Promise.reject(new Error("Crash Panel: unhandled rejection")),
    },
  ];
  return all.filter((i) => `${i.label} ${i.detail ?? ""}`.toLowerCase().includes(q));
}

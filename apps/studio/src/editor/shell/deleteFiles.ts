import { undo } from "../../blocks/undoBridge.ts";
import { createRequest } from "../../extensions/requests.ts";
import { commitBackpack, getBackpack } from "../../project/backpackStore.ts";
import { isAssetUsed, itemLabel } from "../../project/fileClipboard.ts";
import { kindOf } from "../../project/folders.ts";
import { findStyle, type Project } from "../../project/model.ts";
import { store } from "../../project/store.ts";
import { getSetting } from "../../settings.ts";
import { offerUndo } from "./notifications.ts";

/** What Confirm Before Deleting is asking about. */
export const deleteRequest = createRequest<{
  title: string;
  description: string;
  run: () => void;
} | null>(null);

const named = (names: string[]) => (names.length === 1 ? names[0]! : `${names.length} items`);

function confirmFirst(name: string, notes: (string | false)[], run: () => void) {
  if (!getSetting("editor.confirmDelete")) return run();
  deleteRequest.set({
    title: `Delete ${name}?`,
    description: notes.filter(Boolean).join(" "),
    run,
  });
}

/** Deletes scenes, files, styles, and folders. A pop-up offers to undo it, and Settings can ask first. */
export function deleteFiles(chosen: readonly string[]) {
  const { project } = store.state;
  const ids = chosen.filter((id) => kindOf(project, id));
  if (!ids.length) return;
  const name = named(ids.map((id) => findStyle(project, id)?.name ?? itemLabel(project, id)));
  const has = (kind: string) => ids.some((id) => kindOf(project, id) === kind);
  const used = ids.some((id) => isAssetUsed(project, id));
  confirmFirst(
    name,
    [
      has("scene") && "A scene's nodes and scripts are deleted with it.",
      used && "Nodes that use an asset show nothing.",
      has("folder") && "What's inside a folder moves up a level.",
      "You can undo this, or restore it from Timeline.",
    ],
    () => {
      const before = store.history.peekUndo();
      const refocus = neighborOf(ids);
      removeAll(project, ids);
      refocus();
      const step = store.history.peekUndo();
      if (!step || step === before) return;
      offerUndo({
        title: `Deleted ${name}`,
        detail: used ? "Nodes in this project were using it." : undefined,
        undo,
        // Once something else has changed, Undo would take that back instead.
        until: (done) => store.history.subscribe(() => store.history.peekUndo() !== step && done()),
      });
    },
  );
}

/** Keeps the keyboard in the list: once these are gone, the row after them has the focus, or the one before. */
function neighborOf(ids: readonly string[]) {
  const row = document.activeElement?.closest<HTMLElement>("[data-id]");
  if (!row || !ids.includes(row.dataset.id!)) return () => {};
  const rows = [
    ...(row.closest('[data-slot="row-list"]')?.querySelectorAll<HTMLElement>("[data-id]") ?? []),
  ];
  const at = rows.indexOf(row);
  const stays = (r: HTMLElement) => !ids.includes(r.dataset.id!);
  const next = rows.slice(at).find(stays) ?? rows.slice(0, at).findLast(stays);
  return () => setTimeout(() => !row.isConnected && next?.focus());
}

function removeAll(project: Project, ids: readonly string[]) {
  const folders = ids.filter((id) => kindOf(project, id) === "folder");
  store.together(() => {
    for (const id of ids) {
      const kind = kindOf(project, id);
      if (kind === "scene") store.deleteScene(id);
      else if (kind === "asset") store.deleteAsset(id);
      else if (kind === "file") store.deleteScript(id);
      else if (kind === "style") store.deleteStyle(id);
    }
    // Last, because what's left in a folder moves up a level.
    for (const id of folders) store.deleteFolder(id);
  });
}

/** Takes items out of the Backpack. Undo puts them back where they were. */
export function deleteFromBackpack(ids: readonly string[]) {
  const before = getBackpack();
  const gone = new Set(ids);
  const items = before.filter((item) => gone.has(item.id));
  if (!items.length) return;
  const name = named(items.map((item) => item.name));
  confirmFirst(name, ["It's removed from the Backpack in every project."], () => {
    const refocus = neighborOf(ids);
    commitBackpack(getBackpack().filter((item) => !gone.has(item.id)));
    refocus();
    offerUndo({
      title: `Deleted ${name} from the Backpack`,
      undo: () => {
        const now = getBackpack();
        const kept = new Set(now.map((item) => item.id));
        const old = new Set(before.map((item) => item.id));
        commitBackpack([
          ...now.filter((item) => !old.has(item.id)),
          ...before.flatMap((item) =>
            gone.has(item.id) ? [item] : now.filter((i) => i.id === item.id && kept.has(i.id)),
          ),
        ]);
      },
    });
  });
}

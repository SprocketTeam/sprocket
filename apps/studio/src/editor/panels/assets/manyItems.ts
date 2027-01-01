import { assetsOf } from "../../../project/assets.ts";
import { canDrop, findFolder, kindOf, placeOf, type Drop } from "../../../project/folders.ts";
import { findFile, type Project } from "../../../project/model.ts";
import { store } from "../../../project/store.ts";

export function itemName(project: Project, id: string) {
  const file = findFile(project, id);
  return (
    findFolder(project, id)?.name ??
    project.scenes.find((s) => s.id === id)?.name ??
    assetsOf(project).find((a) => a.id === id)?.name ??
    (file ? `${file.name}.ts` : id)
  );
}

/** The folder all of them are in, or null when they're in different places. */
export function sharedPlace(project: Project, ids: readonly string[]) {
  const places = new Set(
    ids.map((id) =>
      placeOf(
        project,
        findFolder(project, id)?.parent ??
          project.scenes.find((s) => s.id === id)?.folder ??
          assetsOf(project).find((a) => a.id === id)?.folder ??
          findFile(project, id)?.folder,
      ),
    ),
  );
  return places.size === 1 ? [...places][0] : null;
}

// Several items only pick a folder: their places beside one item would fight.
const dropFor = (ids: readonly string[], drop: Drop): Drop =>
  ids.length > 1 ? { folder: drop.folder } : drop;

export function canDropAll(project: Project, ids: readonly string[], drop: Drop) {
  const d = dropFor(ids, drop);
  return ids.length > 0 && ids.every((id) => canDrop(project, id, d));
}

export function moveItems(ids: readonly string[], drop: Drop) {
  if (!canDropAll(store.state.project, ids, drop)) return;
  const d = dropFor(ids, drop);
  store.together(() => {
    for (const id of ids) store.moveToFolder(id, d, itemName(store.state.project, id));
  });
}

/** What Delete would remove: in the project view, only things with a kind (not the Backpack or a node's script). */
export function deletable(project: Project, ids: readonly string[], inBackpack: boolean) {
  return inBackpack ? [...ids] : ids.filter((id) => kindOf(project, id));
}

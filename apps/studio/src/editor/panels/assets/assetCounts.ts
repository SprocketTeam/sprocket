import { assetsOf } from "../../../project/assets.ts";
import { foldersOf, placeOf } from "../../../project/folders.ts";
import type { Project } from "../../../project/model.ts";
import { sceneHome } from "./places.ts";

/** How many things each folder and scene holds, itself left out. */
export function countsIn(project: Project): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  const add = (place: string | undefined) =>
    place !== undefined && counts.set(place, (counts.get(place) ?? 0) + 1);
  for (const scene of project.scenes) add(sceneHome(project, scene));
  for (const folder of foldersOf(project)) add(placeOf(project, folder.parent));
  for (const file of project.files ?? []) add(placeOf(project, file.folder));
  for (const asset of assetsOf(project)) add(placeOf(project, asset.folder));
  return counts;
}

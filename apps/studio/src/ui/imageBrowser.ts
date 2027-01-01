import { assetIdOf, assetRef, isImage } from "../project/assets.ts";
import { findFolder, foldersOf } from "../project/folders.ts";
import type { Asset, Folder, Project } from "../project/model.ts";

export type BrowseItem =
  | { kind: "none" }
  | { kind: "folder"; folder: Folder }
  | { kind: "image"; asset: Asset; ref: string };

const placeIn = (project: Project, folder: string | undefined) =>
  findFolder(project, folder) ? folder : undefined;

// Folders that hold an image somewhere inside, so empty branches stay out of the way.
function foldersWithImages(project: Project, images: Asset[]): Set<string> {
  const ids = new Set<string>();
  for (const image of images)
    for (let id = placeIn(project, image.folder); id !== undefined && !ids.has(id);) {
      ids.add(id);
      id = placeIn(project, findFolder(project, id)?.parent);
    }
  return ids;
}

/** What shows in a folder (undefined is the top), or every image whose name matches the search. */
export function browseItems(
  project: Project,
  folder: string | undefined,
  query: string,
  allowNone: boolean,
): BrowseItem[] {
  const images = (project.assets ?? []).filter(isImage);
  const byName = (a: { name: string }, b: { name: string }) =>
    a.name.localeCompare(b.name, undefined, { numeric: true });
  const image = (asset: Asset): BrowseItem => ({ kind: "image", asset, ref: assetRef(asset.id) });
  const q = query.trim().toLowerCase();
  if (q)
    return images
      .filter((a) => a.name.toLowerCase().includes(q))
      .sort(byName)
      .map(image);
  const holding = foldersWithImages(project, images);
  const folders = foldersOf(project)
    .filter((f) => holding.has(f.id) && placeIn(project, f.parent) === folder)
    .sort(byName)
    .map((f): BrowseItem => ({ kind: "folder", folder: f }));
  const here = images
    .filter((a) => placeIn(project, a.folder) === folder)
    .sort(byName)
    .map(image);
  return [
    ...(allowNone && folder === undefined ? [{ kind: "none" } as const] : []),
    ...folders,
    ...here,
  ];
}

/** The folders from the top down to the one an image is in. */
export function pathOf(project: Project, value: string): string[] {
  const id = assetIdOf(value);
  const asset = id ? project.assets?.find((a) => a.id === id) : undefined;
  const path: string[] = [];
  for (let f = placeIn(project, asset?.folder); f !== undefined && !path.includes(f);) {
    path.unshift(f);
    f = placeIn(project, findFolder(project, f)?.parent);
  }
  return path;
}

export const itemKey = (item: BrowseItem) =>
  item.kind === "none" ? "none" : item.kind === "folder" ? `folder:${item.folder.id}` : item.ref;

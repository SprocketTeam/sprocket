import { newId } from "../id";
import { assetRef, assetsOf, freeAssetName, getAssetBytes, putAssetBytes } from "./assets.ts";
import {
  canDrop,
  findFolder,
  foldersOf,
  freeFolderName,
  kindOf,
  moveItem,
  placeOf,
} from "./folders.ts";
import { freshStyleName } from "./styles.ts";
import {
  allNodes,
  copyTree,
  freshScriptName,
  styleFilesOf,
  uniqueSceneName,
  type Project,
  type Scene,
  type ScriptFile,
} from "./model.ts";

export interface FileClipboard {
  ids: string[];
  cut: boolean;
}

export interface FilePaste {
  project: Project;
  /** The top-level new (or moved) items. */
  ids: string[];
  /** Copied pictures and sounds whose bytes still need copying: [from, to]. */
  bytes: [string, string][];
}

/** The items Files can copy or move; one inside a selected folder comes along with it. */
export function topItems(project: Project, ids: readonly string[]): string[] {
  const places = new Map<string, string | undefined>([
    ...foldersOf(project).map((f): [string, string | undefined] => [f.id, f.parent]),
    ...project.scenes.map((s): [string, string | undefined] => [s.id, s.folder]),
    ...assetsOf(project).map((a): [string, string | undefined] => [a.id, a.folder]),
    ...(project.files ?? []).map((f): [string, string | undefined] => [f.id, f.folder]),
    ...styleFilesOf(project).map((s): [string, string | undefined] => [s.id, s.folder]),
  ]);
  const inside = (id: string) => {
    for (let f = findFolder(project, places.get(id)); f; f = findFolder(project, f.parent))
      if (ids.includes(f.id)) return true;
    return false;
  };
  return ids.filter((id, i) => places.has(id) && ids.indexOf(id) === i && !inside(id));
}

const withFolder = <T extends object>(item: T, folder: string | undefined): T => {
  const next = { ...item } as T & { folder?: string };
  if (folder === undefined) delete next.folder;
  else next.folder = folder;
  return next;
};

function copyOne(
  from: Project,
  id: string,
  into: string | undefined,
  acc: FilePaste,
): string | undefined {
  const { project } = acc;
  switch (kindOf(from, id)) {
    case "folder": {
      const folder = findFolder(from, id)!;
      const copy = {
        id: newId(),
        name: freeFolderName(project, into, folder.name),
        ...(into !== undefined && { parent: into }),
      };
      acc.project = { ...project, folders: [...foldersOf(project), copy] };
      const inside = [
        ...foldersOf(from).filter((f) => f.parent === id),
        ...from.scenes.filter((s) => s.folder === id),
        ...assetsOf(from).filter((a) => a.folder === id),
        ...(from.files ?? []).filter((f) => f.folder === id),
        ...styleFilesOf(from).filter((s) => s.folder === id),
      ];
      for (const item of inside) copyOne(from, item.id, copy.id, acc);
      return copy.id;
    }
    case "scene": {
      const scene = from.scenes.find((s) => s.id === id)!;
      const { parent: _, ...rest } = scene;
      const copy: Scene = withFolder(
        {
          ...rest,
          id: newId(),
          name: uniqueSceneName(project, scene.name.replace(/\d+$/, "") || scene.name),
          root: scene.root && copyTree(scene.root),
          settings: { ...scene.settings },
        },
        into,
      );
      acc.project = { ...project, scenes: [...project.scenes, copy] };
      return copy.id;
    }
    case "asset": {
      const asset = assetsOf(from).find((a) => a.id === id)!;
      const copy = withFolder(
        {
          ...asset,
          id: newId(),
          name: freeAssetName(
            assetsOf(project).map((a) => a.name),
            asset.name,
          ),
        },
        into,
      );
      acc.project = { ...project, assets: [...assetsOf(project), copy] };
      acc.bytes.push([asset.id, copy.id]);
      return copy.id;
    }
    case "file": {
      const file = (from.files ?? []).find((f) => f.id === id)!;
      const { autoload: _, ...rest } = file;
      const copy: ScriptFile = withFolder(
        {
          ...structuredClone(rest),
          id: newId(),
          name: freshScriptName(project, file.name),
        },
        into,
      );
      acc.project = { ...project, files: [...(project.files ?? []), copy] };
      return copy.id;
    }
    case "style": {
      const style = styleFilesOf(from).find((s) => s.id === id)!;
      const copy = withFolder(
        { ...structuredClone(style), id: newId(), name: freshStyleName(project, style.name) },
        into,
      );
      acc.project = { ...project, styles: [...styleFilesOf(project), copy] };
      return copy.id;
    }
  }
}

/** Pastes copies (new ids, unique names) into a folder, or moves what was cut. */
export function pasteItems(
  project: Project,
  clip: FileClipboard,
  folder: string | undefined,
): FilePaste {
  // A scene holds files and assets too, but a folder or scene pasted there goes to the top level.
  const placeFor = (id: string) => {
    const scene = kindOf(project, folder ?? "") === "scene";
    return !scene || canDrop(project, id, { folder }) ? placeOf(project, folder) : undefined;
  };
  const ids = topItems(project, clip.ids);
  const acc: FilePaste = { project, ids: [], bytes: [] };
  for (const id of ids) {
    const into = placeFor(id);
    if (clip.cut) {
      const moved = moveItem(acc.project, id, { folder: into });
      if (moved === acc.project) continue;
      acc.project = moved;
      acc.ids.push(id);
    } else {
      const made = copyOne(project, id, into, acc);
      if (made) acc.ids.push(made);
    }
  }
  return acc;
}

export async function copyAssetBytes(workspace: string, pairs: [string, string][]) {
  for (const [from, to] of pairs) {
    try {
      const blob = await getAssetBytes(workspace, from);
      if (blob) await putAssetBytes(workspace, to, blob);
    } catch {}
  }
}

/** Whether any node shows this picture or sound. */
export function isAssetUsed(project: Project, id: string) {
  const ref = assetRef(id);
  return project.scenes.some((s) =>
    allNodes(s.root).some((n) => Object.values(n.props).includes(ref)),
  );
}

export function itemLabel(project: Project, id: string) {
  const file = (project.files ?? []).find((f) => f.id === id);
  return (
    findFolder(project, id)?.name ??
    project.scenes.find((s) => s.id === id)?.name ??
    assetsOf(project).find((a) => a.id === id)?.name ??
    styleFilesOf(project).find((s) => s.id === id)?.name ??
    (file ? `${file.name}.ts` : id)
  );
}

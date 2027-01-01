import { assetsOf, isFont, isImage, isSound } from "./assets.ts";
import { QUESTION_SCENE } from "./builtInScenes.ts";
import { prefabsFolder, findScene, hasOwnScene } from "./model.ts";
import type {
  Asset,
  BaseNode,
  Folder,
  NodeScript,
  Project,
  Scene,
  ScriptFile,
  StyleFile,
} from "./model.ts";

export type ItemKind = "folder" | "scene" | "asset" | "file" | "style";

export const ITEM_DRAG_TYPE = "application/x-sprocket-item";

export const foldersOf = (project: Project): Folder[] => project.folders ?? [];

export const findFolder = (project: Project, id: string | undefined) =>
  id === undefined ? undefined : foldersOf(project).find((f) => f.id === id);

/** The folder (or scene) an item shows in: a missing one counts as the top level. */
export function placeOf(project: Project, folder: string | undefined) {
  return findFolder(project, folder) || project.scenes.some((s) => s.id === folder)
    ? folder
    : undefined;
}

export const childFolders = (project: Project, parent: string | undefined) =>
  foldersOf(project).filter((f) => placeOf(project, f.parent) === parent);

/** The folder and every folder inside it, however deep. */
export function folderAndInside(project: Project, id: string): Set<string> {
  const ids = new Set([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const f of foldersOf(project))
      if (f.parent !== undefined && ids.has(f.parent) && !ids.has(f.id)) {
        ids.add(f.id);
        grew = true;
      }
  }
  return ids;
}

/** Folder names follow the asset rules, and are unique among their siblings. */
export function folderNameProblem(
  project: Project,
  id: string | undefined,
  parent: string | undefined,
  name: string,
): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a name.";
  if (/[\\/:*?"<>|]/.test(trimmed)) return "A name can't have \\ / : * ? \" < > or |.";
  if (childFolders(project, parent).some((f) => f.id !== id && f.name === trimmed))
    return `There's already a folder named ${trimmed} here.`;
  return undefined;
}

export function freeFolderName(project: Project, parent: string | undefined, name = "New Folder") {
  const taken = new Set(childFolders(project, parent).map((f) => f.name));
  if (!taken.has(name)) return name;
  for (let n = 2; ; n++) if (!taken.has(`${name} ${n}`)) return `${name} ${n}`;
}

/** The folders an item is in, from the top, each followed by a slash. */
export function folderPath(
  project: Project,
  id: string | undefined,
  seen = new Set<string>(),
): string {
  const folder = id !== undefined && !seen.has(id) ? findFolder(project, id) : undefined;
  return folder ? `${folderPath(project, folder.parent, seen.add(folder.id))}${folder.name}/` : "";
}

export function kindOf(project: Project, id: string): ItemKind | undefined {
  if (foldersOf(project).some((f) => f.id === id)) return "folder";
  if (project.scenes.some((s) => s.id === id)) return "scene";
  if ((project.assets ?? []).some((a) => a.id === id)) return "asset";
  if ((project.files ?? []).some((f) => f.id === id)) return "file";
  if ((project.styles ?? []).some((f) => f.id === id)) return "style";
  return undefined;
}

export interface Drop {
  /** The folder (or scene) it goes in; undefined is the top level. */
  folder: string | undefined;
  /** An item of the same kind to go beside; without it the item goes last. */
  beside?: { id: string; after: boolean };
}

/** Whether a drop does anything: a folder can't go inside itself, and only files and assets go in a scene. */
export function canDrop(project: Project, id: string, drop: Drop) {
  if (drop.beside?.id === id) return false;
  const kind = kindOf(project, id);
  if (!kind) return false;
  if (drop.folder !== undefined && !findFolder(project, drop.folder))
    if (kindOf(project, drop.folder) !== "scene" || kind === "folder" || kind === "scene")
      return false;
  if (drop.beside && kindOf(project, drop.beside.id) !== kind) return false;
  if (kind === "folder" && drop.folder !== undefined)
    return !folderAndInside(project, id).has(drop.folder);
  return true;
}

// Sets an optional field, or leaves it out entirely when there's no value.
function withField<T extends object, K extends keyof T>(item: T, key: K, value: T[K] | undefined) {
  const next = { ...item };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
}

function place<T extends { id: string }>(
  list: T[],
  id: string,
  update: (item: T) => T,
  beside: Drop["beside"],
): T[] {
  const item = list.find((x) => x.id === id);
  if (!item) return list;
  const rest = list.filter((x) => x.id !== id);
  const at = beside ? rest.findIndex((x) => x.id === beside.id) : -1;
  if (at < 0) return [...rest, update(item)];
  rest.splice(beside!.after ? at + 1 : at, 0, update(item));
  return rest;
}

/** Moves a folder, scene, asset or file into a folder (or the top level), beside another if given. */
export function moveItem(project: Project, id: string, drop: Drop): Project {
  if (!canDrop(project, id, drop)) return project;
  const set = <T extends { folder?: string }>(item: T) => withField(item, "folder", drop.folder);
  switch (kindOf(project, id)) {
    case "folder":
      return {
        ...project,
        folders: place(
          foldersOf(project),
          id,
          (f) => withField(f, "parent", drop.folder),
          drop.beside,
        ),
      };
    case "scene":
      return { ...project, scenes: place(project.scenes, id, set, drop.beside) };
    case "asset":
      return { ...project, assets: place(project.assets ?? [], id, set, drop.beside) };
    case "file":
      return { ...project, files: place(project.files ?? [], id, set, drop.beside) };
    case "style":
      return { ...project, styles: place(project.styles ?? [], id, set, drop.beside) };
    default:
      return project;
  }
}

/** Removes a folder; what was in it moves up to the folder it was in. */
export function removeFolder(project: Project, id: string): Project {
  const folder = findFolder(project, id);
  if (!folder) return project;
  const up = placeOf(project, folder.parent);
  const lift = <T extends { folder?: string }>(item: T) =>
    item.folder === id ? withField(item, "folder", up) : item;
  return {
    ...project,
    folders: foldersOf(project)
      .filter((f) => f.id !== id)
      .map((f) => (f.parent === id ? withField(f, "parent", up) : f)),
    scenes: project.scenes.map(lift),
    ...(project.assets && { assets: project.assets.map(lift) }),
    ...(project.files && { files: project.files.map(lift) }),
    ...(project.styles && { styles: project.styles.map(lift) }),
  };
}

/** Where a scene moved by one lands: in Assets, past the next scene in its own folder; -1 if nowhere. */
export function sceneMoveTarget(project: Project, id: string, by: -1 | 1, inFolder: boolean) {
  const { scenes } = project;
  const from = scenes.findIndex((s) => s.id === id);
  if (from < 0) return -1;
  const place = placeOf(project, scenes[from]!.folder);
  for (let i = from + by; i >= 0 && i < scenes.length; i += by)
    if (!inFolder || placeOf(project, scenes[i]!.folder) === place) return i;
  return -1;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** File-manager order: case-insensitive, with numbers in counting order ("Level 2" before "Level 10"). */
export const byName =
  <T>(nameOf: (item: T) => string) =>
  (a: T, b: T) =>
    collator.compare(nameOf(a), nameOf(b));

/** A row of the Explorer's files tree. */
export type FileRow = { id: string; depth: number; parent?: string } & (
  | { kind: "folder"; folder: Folder; open: boolean }
  /** `open` only when it has subscenes or things kept in it, which show inside it (ADR 0028). */
  | { kind: "scene"; scene: Scene; open?: boolean }
  /** First inside an open scene that has subscenes: the scene itself, as the Hierarchy shows a root. Not selectable. */
  | { kind: "sceneRoot"; scene: Scene }
  | { kind: "file"; file: ScriptFile }
  | { kind: "style"; style: StyleFile }
  | { kind: "image"; asset: Asset }
  | { kind: "sound"; asset: Asset }
  | { kind: "font"; asset: Asset }
  | { kind: "bases"; open: boolean }
  | { kind: "base"; base: BaseNode; open: boolean }
  | { kind: "baseScript"; script: NodeScript }
  | { kind: "manifest" }
  /** A scene that's built in, until the project has its own copy. */
  | { kind: "builtIn"; scene: Scene }
);

export const BASES_ROW = "hidden:bases";
export const MANIFEST_ROW = "hidden:sprocket.json";
/** Rows the project's own files make, shown with Show Hidden Files: `bases/` and `sprocket.json`, as in a git tree. */
function hiddenRows(project: Project, open: ReadonlySet<string>): FileRow[] {
  const bases = project.bases ?? [];
  const rows: FileRow[] = [];
  if (bases.length) {
    rows.push({ kind: "bases", id: BASES_ROW, open: open.has(BASES_ROW), depth: 0 });
    if (open.has(BASES_ROW))
      for (const base of bases) {
        const id = `hidden:base:${base.type}`;
        rows.push({ kind: "base", id, base, open: open.has(id), depth: 1, parent: BASES_ROW });
        if (open.has(id))
          for (const script of base.scripts ?? [])
            rows.push({ kind: "baseScript", id: script.id, script, depth: 2, parent: id });
      }
  }
  if (!hasOwnScene(project, QUESTION_SCENE)) {
    const scene = findScene(project, QUESTION_SCENE)!;
    const prefabs = prefabsFolder(project)?.id;
    rows.push(
      prefabs
        ? { kind: "builtIn", id: scene.id, scene, depth: 1, parent: prefabs }
        : { kind: "builtIn", id: scene.id, scene, depth: 0 },
    );
  }
  rows.push({ kind: "manifest", id: MANIFEST_ROW, depth: 0 });
  return rows;
}

/** Folders first, then scenes, script files, images, sounds and fonts together, each by name. */
export function fileRows(project: Project, open: ReadonlySet<string>, hidden = false): FileRow[] {
  const rows = rowsIn(project, open);
  if (!hidden) return rows;
  const bases = hiddenRows(project, open);
  const manifest = bases.pop()!;
  const question = bases.at(-1);
  if (question?.kind === "builtIn" && question.parent) {
    bases.pop();
    const folder = rows.findIndex((r) => r.id === question.parent);
    if (open.has(question.parent)) rows.splice(folder + 1, 0, question);
  }
  const firstItem = rows.findIndex((r) => r.depth === 0 && r.kind !== "folder");
  rows.splice(firstItem < 0 ? rows.length : firstItem, 0, ...bases);
  return [...rows, manifest];
}

function rowsIn(
  project: Project,
  open: ReadonlySet<string>,
  parent?: string,
  depth = 0,
): FileRow[] {
  const here = <T extends { folder?: string }>(items: T[]) =>
    items.filter((x) => placeOf(project, x.folder) === parent);
  const at = { depth, ...(parent !== undefined && { parent }) };
  const sceneRows = (scene: Scene): FileRow[] => {
    const inside =
      project.scenes.some((s) => s.parent === scene.id) ||
      [...(project.files ?? []), ...(project.styles ?? []), ...assetsOf(project)].some(
        (x) => x.folder === scene.id,
      );
    if (!inside) return [{ kind: "scene", id: scene.id, scene, ...at }];
    const isOpen = open.has(scene.id);
    return [
      { kind: "scene", id: scene.id, scene, open: isOpen, ...at },
      ...(isOpen ? rowsIn(project, open, scene.id, depth + 1) : []),
    ];
  };
  // A scene's subscenes keep their order; everything else goes by name.
  const subscenes =
    parent === undefined
      ? []
      : project.scenes.filter((s) => s.parent === parent).flatMap(sceneRows);
  const items: [string, FileRow[]][] = [
    ...here(project.scenes.filter((s) => !s.parent)).map((scene): [string, FileRow[]] => [
      scene.name,
      sceneRows(scene),
    ]),
    ...here(project.files ?? []).map((file): [string, FileRow[]] => [
      `${file.name}.ts`,
      [{ kind: "file", id: file.id, file, ...at }],
    ]),
    ...here(project.styles ?? []).map((style): [string, FileRow[]] => [
      style.name,
      [{ kind: "style", id: style.id, style, ...at }],
    ]),
    ...here(assetsOf(project).filter(isImage)).map((asset): [string, FileRow[]] => [
      asset.name,
      [{ kind: "image", id: asset.id, asset, ...at }],
    ]),
    ...here(assetsOf(project).filter(isSound)).map((asset): [string, FileRow[]] => [
      asset.name,
      [{ kind: "sound", id: asset.id, asset, ...at }],
    ]),
    ...here(assetsOf(project).filter(isFont)).map((asset): [string, FileRow[]] => [
      asset.name,
      [{ kind: "font", id: asset.id, asset, ...at }],
    ]),
  ];
  const owner = parent === undefined ? undefined : project.scenes.find((s) => s.id === parent);
  const root: FileRow[] =
    owner && subscenes.length
      ? [{ kind: "sceneRoot", id: `root:${owner.id}`, scene: owner, ...at }]
      : [];
  return [
    ...root,
    ...childFolders(project, parent)
      .sort(byName((f) => f.name))
      .flatMap((folder): FileRow[] => [
        { kind: "folder", id: folder.id, folder, open: open.has(folder.id), ...at },
        ...(open.has(folder.id) ? rowsIn(project, open, folder.id, depth + 1) : []),
      ]),
    ...subscenes,
    ...items.sort(byName(([name]) => name)).flatMap(([, rows]) => rows),
  ];
}

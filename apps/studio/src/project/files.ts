import { pickFiles } from "@sprocket/ui/chrome/file-input";
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { assetsOf, copyAssets, getAssetBytes, putAssetBytes, removeAllAssets } from "./assets.ts";
import { fromJson, toJson } from "./json.ts";
import {
  filesToProject,
  isBinaryPath,
  isProjectFile,
  isSafePath,
  MANIFEST,
  NewerProjectError,
  projectToFiles,
  TreeError,
  type TreeFiles,
} from "./git/tree.ts";
import { migrateProject } from "./migrate.ts";
import { SCHEMA, type Project } from "./model.ts";
import { setItemMakingRoom } from "./storageRoom.ts";
import { kept } from "../hot.ts";
import { newId } from "../id";
import { emit } from "../listeners.ts";
import { isDesktop } from "../desktop/platform.ts";

export interface ProjectEntry {
  id: string;
  name: string;
  created: number;
  opened: number;
  modified: number;
  template?: string;
  file?: string;
  /** Where the file is on disk, in the desktop app. */
  path?: string;
  unsaved?: boolean;
  /** Blocks moved since the last save; whether that counts as unsaved is a setting. */
  moved?: boolean;
}

const INDEX_KEY = "sprocket:projects";
const CURRENT_KEY = "sprocket:current-project";
export const FILE_EXTENSION = ".sprocket";

export const projectKey = (id: string) => `sprocket:project:${id}`;
export const timelineKey = (id: string) => `sprocket:timeline:${id}`;
export const commitsKey = (id: string) => `sprocket:commits:${id}`;

// Shared across hot updates, so whoever has the old module and whoever has the new one see one list.
const listeners = kept(import.meta.hot, "listeners", () => new Set<() => void>());
const loaded = kept(import.meta.hot, "loaded", () => ({ index: null as ProjectEntry[] | null }));

function read<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(key);
    return raw ? fromJson<T>(raw) : undefined;
  } catch {
    return undefined;
  }
}

function write(key: string, value: unknown) {
  try {
    setItemMakingRoom(key, toJson(value));
  } catch {
    // Storage full or blocked; it stays in memory until the page closes.
  }
}

function entries(): ProjectEntry[] {
  loaded.index ??= read<ProjectEntry[]>(INDEX_KEY) ?? [];
  return loaded.index;
}

function setEntries(next: ProjectEntry[]) {
  loaded.index = next;
  write(INDEX_KEY, next);
  emit(listeners);
}

export const projectList = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  get: (): ProjectEntry[] => {
    const list = entries();
    if (sorted?.from !== list)
      sorted = { from: list, list: [...list].sort((a, b) => b.opened - a.opened) };
    return sorted.list;
  },
};
let sorted: { from: ProjectEntry[]; list: ProjectEntry[] } | undefined;

export function findEntry(id: string): ProjectEntry | undefined {
  return entries().find((e) => e.id === id);
}

export function updateEntry(id: string, patch: Partial<ProjectEntry>) {
  if (!findEntry(id)) return;
  setEntries(entries().map((e) => (e.id === id ? { ...e, ...patch } : e)));
}

export function currentProjectId(): string {
  const current = read<string>(CURRENT_KEY);
  if (current && findEntry(current)) return current;
  const recent = projectList.get()[0];
  if (recent) return recent.id;
  return addProject(
    { schema: SCHEMA, name: "Untitled", type: "app", scenes: [], settings: {} },
    "empty",
  );
}

export function setCurrentProject(id: string) {
  write(CURRENT_KEY, id);
  updateEntry(id, { opened: Date.now() });
}

export function loadProject(id: string): Project | undefined {
  const project = read<Project>(projectKey(id));
  return project && migrateProject(project);
}

export function addProject(project: Project, template?: string, file?: string): string {
  const id = newId();
  const now = Date.now();
  write(projectKey(id), project);
  setEntries([
    ...entries(),
    {
      id,
      name: project.name,
      created: now,
      opened: now,
      modified: now,
      ...(template && { template }),
      ...(file && { file }),
    },
  ]);
  return id;
}

export async function duplicateProject(id: string): Promise<string | undefined> {
  const project = loadProject(id);
  const entry = findEntry(id);
  if (!project || !entry) return;
  // A copy starts its own cloud data.
  const { id: _cloud, ...rest } = project;
  const copy = addProject(
    { ...rest, name: copyName(project.name), created: Date.now() },
    entry.template,
  );
  await copyAssets(
    id,
    copy,
    assetsOf(project).map((a) => a.id),
  );
  return copy;
}

/** The project apart from the one in Sprocket Cloud it came from, so neither replaces the other. */
export const apartFromCloud = (project: Project): Project => ({
  ...project,
  id: newId(),
  name: copyName(project.name),
});

/** Changes a project that isn't open. Throws when the browser can't store it. */
export function replaceStored(id: string, project: Project) {
  setItemMakingRoom(projectKey(id), toJson(project), id);
  const entry = findEntry(id);
  updateEntry(id, {
    name: project.name,
    modified: Date.now(),
    // The file doesn't have the change until the next save.
    ...((entry?.file || entry?.path) && { unsaved: true }),
  });
}

function copyName(name: string) {
  const taken = new Set(entries().map((e) => e.name));
  const base = name.replace(/ copy( \d+)?$/, "");
  if (!taken.has(`${base} copy`)) return `${base} copy`;
  for (let n = 2; ; n++) if (!taken.has(`${base} copy ${n}`)) return `${base} copy ${n}`;
}

export function removeProject(id: string) {
  for (const key of [projectKey(id), timelineKey(id), commitsKey(id)]) {
    try {
      localStorage.removeItem(key);
    } catch {}
  }
  void forgetHandle(id);
  void removeAllAssets(id);
  setEntries(entries().filter((e) => e.id !== id));
}

export function fileNameFor(name: string) {
  return `${name.replace(/[\\/:*?"<>|]+/g, "").trim() || "Untitled"}${FILE_EXTENSION}`;
}

// Only in a handed-in file: the Timeline it was made with, for a teacher to step through.
const TIMELINE_ENTRY = "timeline.json";

const MB = 1024 * 1024;
/** What a file may unpack to, so a small zip can't fill the memory. */
export const UNPACKED_LIMITS = { files: 50_000, text: 64 * MB, total: 256 * MB };

/** One Timeline version in a handed-in file. */
export interface HandedInVersion {
  time: number;
  label: string;
  project: Project;
}

/** Asset bytes by asset id. */
export type AssetFiles = Record<string, Uint8Array>;
type Bytes = Uint8Array<ArrayBuffer>;

let extensionSource: (id: string) => string | undefined = () => undefined;

export function setExtensionSources(lookup: (id: string) => string | undefined) {
  extensionSource = lookup;
}

function withSources(project: Project): Project {
  const ids = project.extensions ?? [];
  const sources: Record<string, string> = {};
  for (const id of ids) {
    const url = extensionSource(id) ?? project.extensionSources?.[id];
    if (url) sources[id] = url;
  }
  const { extensionSources: _, ...rest } = project;
  return Object.keys(sources).length ? { ...rest, extensionSources: sources } : rest;
}

/** A `.sprocket` file: a zip of the same files Source Control has (ADR 0037). */
export function toFile(
  project: Project,
  files: AssetFiles = {},
  history?: HandedInVersion[],
  extra: AssetFiles = {},
  /** When the files inside say they changed. */
  mtime = new Date(),
): Bytes {
  const zip: Zippable = { ...extra };
  for (const [path, content] of Object.entries(projectToFiles(withSources(project), files)))
    // Images and sounds are compressed already.
    zip[path] = typeof content === "string" ? strToU8(content) : [content, { level: 0 }];
  if (history?.length) zip[TIMELINE_ENTRY] = strToU8(toJson(history));
  return zipSync(zip, { level: 6, mtime }) as Bytes;
}

export class ProjectFileError extends Error {}

/** Opens a `.sprocket` file. Without `assets`, its images and sounds stay packed. */
export function fromFile(
  bytes: Uint8Array,
  fileName: string,
  { assets = true }: { assets?: boolean } = {},
): { project: Project; files: AssetFiles; history?: HandedInVersion[] } {
  const sizes = { files: 0, text: 0, total: 0 };
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        if (name !== TIMELINE_ENTRY && !(isProjectFile(name) && isSafePath(name))) return false;
        const binary = isBinaryPath(name);
        if (binary && !assets) return false;
        sizes.files++;
        sizes.total += originalSize;
        if (!binary) sizes.text += originalSize;
        if (
          sizes.files > UNPACKED_LIMITS.files ||
          sizes.text > UNPACKED_LIMITS.text ||
          sizes.total > UNPACKED_LIMITS.total
        )
          throw new ProjectFileError(`${fileName} is too big to open.`);
        return true;
      },
    });
  } catch (error) {
    if (error instanceof ProjectFileError) throw error;
    throw new ProjectFileError(`${fileName} isn't a Sprocket project.`);
  }
  if (!entries[MANIFEST]) throw new ProjectFileError(`${fileName} isn't a Sprocket project.`);
  const { [TIMELINE_ENTRY]: timeline, ...tree } = entries;
  let read: ReturnType<typeof filesToProject>;
  try {
    read = filesToProject(tree satisfies TreeFiles);
  } catch (error) {
    if (error instanceof NewerProjectError)
      throw new ProjectFileError(`${fileName} was made by a newer Sprocket. Refresh to update.`);
    if (error instanceof TreeError)
      throw new ProjectFileError(`${fileName} is damaged: ${error.message}`);
    throw error;
  }
  const history = timeline && readHistory(timeline);
  return { project: read.project, files: read.assets, ...(history?.length && { history }) };
}

// A Timeline that doesn't read is left out; the project still opens.
function readHistory(bytes: Uint8Array): HandedInVersion[] | undefined {
  try {
    const list: unknown = fromJson(strFromU8(bytes));
    if (!Array.isArray(list)) return undefined;
    return list.flatMap((v: Partial<HandedInVersion>) =>
      v && typeof v.time === "number" && typeof v.label === "string" && v.project
        ? [{ time: v.time, label: v.label, project: migrateProject(v.project) }]
        : [],
    );
  } catch {
    return undefined;
  }
}

/** The project as a file, with its assets' bytes from this browser. */
export async function projectFile(
  id: string,
  project: Project,
  history?: HandedInVersion[],
  /** Other files to put in it, by path. Opening it leaves them out. */
  extra?: AssetFiles,
): Promise<Bytes> {
  const files: AssetFiles = {};
  for (const asset of assetsOf(project)) {
    const blob = await getAssetBytes(id, asset.id);
    if (blob) files[asset.id] = new Uint8Array(await blob.arrayBuffer());
  }
  return toFile(project, files, history, extra);
}

/** Keeps a file's asset bytes in this browser, for the project with this id. */
export async function storeAssetFiles(id: string, project: Project, files: AssetFiles) {
  for (const asset of assetsOf(project)) {
    const bytes = files[asset.id];
    if (bytes) await putAssetBytes(id, asset.id, new Blob([bytes as Bytes], { type: asset.type }));
  }
}

// File handles can't go in localStorage, but IndexedDB keeps them, so Save writes back to the
// same file after a refresh (Chromium browsers only).

const PICKER_TYPES = [
  { description: "Sprocket project", accept: { "application/zip": [FILE_EXTENSION] } },
];

function handles<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T | undefined>((resolve) => {
    const open = indexedDB.open("sprocket-files", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("handles");
    open.onerror = () => resolve(undefined);
    open.onsuccess = () => {
      const request = run(open.result.transaction("handles", mode).objectStore("handles"));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(undefined);
    };
  });
}

const getHandle = (id: string) =>
  handles<FileSystemFileHandle>("readonly", (s) => s.get(id) as IDBRequest<FileSystemFileHandle>);
const keepHandle = (id: string, handle: FileSystemFileHandle) =>
  handles("readwrite", (s) => s.put(handle, id));
const forgetHandle = (id: string) => handles("readwrite", (s) => s.delete(id));

const cancelled = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

async function writable(handle: FileSystemFileHandle) {
  const options = { mode: "readwrite" } as const;
  if ((await handle.queryPermission?.(options)) === "granted") return true;
  return (await handle.requestPermission?.(options)) === "granted";
}

export function download(name: string, bytes: Bytes) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;

const DESKTOP_FILTERS = [{ name: "Sprocket project", extensions: [FILE_EXTENSION.slice(1)] }];

const isUntitled = (name: string) => /^(untitled( \d+)?)?$/i.test(name.trim());

/** An untitled project takes the name of the file it's first saved as. */
function namedFor(project: Project, file: string): Project {
  if (!isUntitled(project.name)) return project;
  const name = file.replace(/\.[^.]+$/, "").trim();
  return name ? { ...project, name } : project;
}

export interface SavedFile {
  name: string;
  /** The project as the file holds it, renamed when an untitled one got its file's name. */
  project: Project;
}

async function saveToPath(
  id: string,
  project: Project,
  as: boolean,
  quiet: boolean,
): Promise<SavedFile | undefined> {
  let path = as ? undefined : findEntry(id)?.path;
  if (!path) {
    if (quiet) return;
    const { save } = await import("@tauri-apps/plugin-dialog");
    const picked = await save({
      defaultPath: findEntry(id)?.file ?? fileNameFor(project.name),
      filters: DESKTOP_FILTERS,
    });
    if (!picked) return;
    path = picked.endsWith(FILE_EXTENSION) ? picked : `${picked}${FILE_EXTENSION}`;
    project = namedFor(project, baseName(path));
  }
  const { writeFile } = await import("@tauri-apps/plugin-fs");
  await writeFile(path, await projectFile(id, project));
  updateEntry(id, { path });
  return { name: baseName(path), project };
}

export async function saveToDisk(
  id: string,
  project: Project,
  { as = false, quiet = false }: { as?: boolean; quiet?: boolean } = {},
): Promise<SavedFile | undefined> {
  if (isDesktop()) return saveToPath(id, project, as, quiet);
  let handle = as ? undefined : await getHandle(id);
  if (quiet) {
    if (!handle) return;
    // Asking takes a click, which auto save doesn't have.
    if ((await handle.queryPermission?.({ mode: "readwrite" })) === "prompt")
      throw new ProjectFileError(
        `Your browser needs permission to save to ${handle.name}. Save to allow it.`,
      );
  }
  if (handle && !(await writable(handle))) handle = undefined;
  if (!handle) {
    if (quiet) return;
    const picker = globalThis.showSaveFilePicker;
    if (!picker) {
      const name = fileNameFor(project.name);
      download(name, await projectFile(id, project));
      return { name, project };
    }
    try {
      handle = await picker({
        suggestedName: findEntry(id)?.file ?? fileNameFor(project.name),
        types: PICKER_TYPES,
      });
    } catch (error) {
      if (cancelled(error)) return;
      throw error;
    }
    await keepHandle(id, handle);
    project = namedFor(project, handle.name);
  }
  const bytes = await projectFile(id, project);
  const stream = await handle.createWritable();
  await stream.write(bytes);
  await stream.close();
  return { name: handle.name, project };
}

export interface OpenedFile {
  project: Project;
  files: AssetFiles;
  history?: HandedInVersion[];
  name: string;
  existing?: string;
  handle?: FileSystemFileHandle;
  path?: string;
}

async function openFromPath(): Promise<OpenedFile | undefined> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const path = await open({ filters: DESKTOP_FILTERS, multiple: false, directory: false });
  if (!path) return;
  const { readFile } = await import("@tauri-apps/plugin-fs");
  const name = baseName(path);
  const read = fromFile(await readFile(path), name);
  const existing = entries().find((e) => e.path === path)?.id;
  return { ...read, name, path, ...(existing && { existing }) };
}

export async function openFromDisk(): Promise<OpenedFile | undefined> {
  if (isDesktop()) return openFromPath();
  const picker = globalThis.showOpenFilePicker;
  if (picker) {
    let handle: FileSystemFileHandle | undefined;
    try {
      [handle] = await picker({ types: PICKER_TYPES, excludeAcceptAllOption: false });
    } catch (error) {
      if (cancelled(error)) return;
      throw error;
    }
    if (!handle) return;
    return openedFile(await handle.getFile(), handle);
  }
  const [file] = await pickFiles({ accept: `${FILE_EXTENSION},application/zip` });
  return file && openedFile(file);
}

/** Reads a project file. With a handle, saving writes to the same file. */
export async function openedFile(file: File, handle?: FileSystemFileHandle): Promise<OpenedFile> {
  const opened = { ...fromFile(await bytesOf(file), file.name), name: file.name };
  if (!handle) return opened;
  for (const entry of entries()) {
    const linked = entry.file === file.name ? await getHandle(entry.id) : undefined;
    if (linked && (await linked.isSameEntry(handle)))
      return { ...opened, existing: entry.id, handle };
  }
  return { ...opened, handle };
}

/** Several `.sprocket` files at once, for testing them without opening any. */
export async function pickProjectFiles(): Promise<{ name: string; bytes: Uint8Array }[]> {
  if (isDesktop()) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const paths = await open({ filters: DESKTOP_FILTERS, multiple: true, directory: false });
    if (!paths) return [];
    const { readFile } = await import("@tauri-apps/plugin-fs");
    return Promise.all(
      [paths].flat().map(async (path) => ({ name: baseName(path), bytes: await readFile(path) })),
    );
  }
  const files = await pickFiles({
    accept: `${FILE_EXTENSION},application/zip`,
    multiple: true,
  });
  return Promise.all(files.map(async (f) => ({ name: f.name, bytes: await bytesOf(f) })));
}

const bytesOf = async (file: Blob) => new Uint8Array(await file.arrayBuffer());

export async function linkFile(id: string, handle: FileSystemFileHandle) {
  await keepHandle(id, handle);
}

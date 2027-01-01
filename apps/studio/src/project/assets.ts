import type { Asset, Project, PropValue, SceneNode } from "./model.ts";
import { drawable } from "./drawable.ts";
import { templateAsset } from "./templateFetch.ts";

export const IMAGE_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};
const EXTENSIONS: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
};
export const IMAGE_ACCEPT = Object.keys(IMAGE_TYPES).join(",");

export const SOUND_TYPES: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/webm": "webm",
  "audio/mp4": "m4a",
};
const SOUND_EXTENSIONS: Record<string, string> = {
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  wav: "audio/wav",
  webm: "audio/webm",
  m4a: "audio/mp4",
};
export const SOUND_ACCEPT = Object.keys(SOUND_TYPES).join(",");
export const isSound = (asset: Asset) => asset.type in SOUND_TYPES;

export const FONT_TYPES: Record<string, string> = {
  "font/woff2": "woff2",
  "font/woff": "woff",
  "font/ttf": "ttf",
  "font/otf": "otf",
};
// What browsers and systems call them besides.
const FONT_ALIASES: Record<string, string> = {
  "application/font-woff2": "font/woff2",
  "application/font-woff": "font/woff",
  "application/x-font-woff": "font/woff",
  "application/x-font-ttf": "font/ttf",
  "application/x-font-truetype": "font/ttf",
  "application/x-font-otf": "font/otf",
  "application/x-font-opentype": "font/otf",
};
const FONT_EXTENSIONS = Object.fromEntries(
  Object.entries(FONT_TYPES).map(([type, extension]) => [extension, type]),
);
export const FONT_ACCEPT = Object.values(FONT_TYPES)
  .map((extension) => `.${extension}`)
  .join(",");
export const isFont = (asset: Asset) => asset.type in FONT_TYPES;

const MB = 1024 * 1024;
export const MAX_IMAGE_SIZE = 5 * MB;
export const MAX_SOUND_SIZE = 15 * MB;
export const MAX_FONT_SIZE = 5 * MB;
export const MAX_PROJECT_ASSETS = 50 * MB;

const PREFIX = "asset:";
export const assetRef = (id: string) => `${PREFIX}${id}`;
export const assetIdOf = (value: PropValue | undefined): string | undefined =>
  typeof value === "string" && value.startsWith(PREFIX) ? value.slice(PREFIX.length) : undefined;

export const ASSET_DRAG_TYPE = "application/x-sprocket-asset";
export const hasAssetDrag = (e: { dataTransfer: DataTransfer }) =>
  e.dataTransfer.types.includes(ASSET_DRAG_TYPE);
export const droppedAssetId = (e: { dataTransfer: DataTransfer }) =>
  e.dataTransfer.getData(ASSET_DRAG_TYPE) || undefined;

/** Every item of a drag of several, beside ASSET_DRAG_TYPE's first one; folders included. */
export const ASSETS_DRAG_TYPE = "application/x-sprocket-assets";
export function droppedAssetIds(e: { dataTransfer: DataTransfer }): string[] {
  const one = droppedAssetId(e);
  try {
    const ids: unknown = JSON.parse(e.dataTransfer.getData(ASSETS_DRAG_TYPE) || "[]");
    if (Array.isArray(ids)) {
      const all = ids.filter((id): id is string => typeof id === "string");
      if (one && all.includes(one)) return all;
    }
  } catch {}
  return one ? [one] : [];
}

export const assetsOf = (project: Project): Asset[] => project.assets ?? [];
export const findAsset = (project: Project, id: string) =>
  assetsOf(project).find((a) => a.id === id);
export const isImage = (asset: Asset) => asset.type in IMAGE_TYPES;
export const extensionOf = (type: string) =>
  IMAGE_TYPES[type] ?? SOUND_TYPES[type] ?? FONT_TYPES[type] ?? "bin";

/** A file's sound type, from its MIME type or else its extension; undefined if it isn't one. */
export function soundTypeOf(file: Pick<Asset, "name" | "type">): string | undefined {
  if (file.type in SOUND_TYPES) return file.type === "audio/x-wav" ? "audio/wav" : file.type;
  if (file.type && file.type !== "application/octet-stream") return undefined;
  return SOUND_EXTENSIONS[file.name.split(".").pop()?.toLowerCase() ?? ""];
}

/** A file's font type, from its MIME type or else its extension; undefined if it isn't one. */
export function fontTypeOf(file: Pick<Asset, "name" | "type">): string | undefined {
  if (file.type in FONT_TYPES) return file.type;
  if (file.type in FONT_ALIASES) return FONT_ALIASES[file.type];
  if (file.type && file.type !== "application/octet-stream") return undefined;
  return FONT_EXTENSIONS[file.name.split(".").pop()?.toLowerCase() ?? ""];
}

/** A file's image type, from its MIME type or else its extension; undefined if it isn't one. */
export function imageTypeOf(file: Pick<Asset, "name" | "type">): string | undefined {
  if (file.type in IMAGE_TYPES) return file.type;
  if (file.type && file.type !== "application/octet-stream") return undefined;
  return EXTENSIONS[file.name.split(".").pop()?.toLowerCase() ?? ""];
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

export interface CheckedImage<F> {
  file: F;
  type: string;
}

/** Which files can be added as images, sounds, or fonts, and a plain reason for each one that can't. */
export function checkImages<F extends Pick<Asset, "name" | "type" | "size">>(
  files: F[],
  project: Project,
): { ok: CheckedImage<F>[]; problems: string[] } {
  let total = assetsOf(project).reduce((sum, a) => sum + a.size, 0);
  const ok: CheckedImage<F>[] = [];
  const problems: string[] = [];
  for (const file of files) {
    const image = imageTypeOf(file);
    const sound = soundTypeOf(file);
    const type = image ?? sound ?? fontTypeOf(file);
    const limit = image ? MAX_IMAGE_SIZE : sound ? MAX_SOUND_SIZE : MAX_FONT_SIZE;
    if (!type)
      problems.push(
        `${file.name} isn't a PNG, JPEG, GIF, WebP or SVG image, an MP3, OGG, WAV or M4A sound, or a WOFF2, WOFF, TTF or OTF font.`,
      );
    else if (file.size > limit)
      problems.push(
        `${file.name} is ${formatSize(file.size)}. ${image ? "Images" : sound ? "Sounds" : "Fonts"} can be up to ${limit / MB} MB.`,
      );
    else if (total + file.size > MAX_PROJECT_ASSETS)
      problems.push(`${file.name} doesn't fit: a project's files can add up to 50 MB.`);
    else {
      total += file.size;
      ok.push({ file, type });
    }
  }
  return { ok, problems };
}

/** The name itself if it's free, or the next free "name 2.png". */
export function freeAssetName(taken: Iterable<string>, name: string) {
  const names = new Set(taken);
  const clean = name.replace(/[\\/:*?"<>|]+/g, "").trim() || "image";
  if (!names.has(clean)) return clean;
  const dot = clean.lastIndexOf(".");
  const [base, ext] = dot > 0 ? [clean.slice(0, dot), clean.slice(dot)] : [clean, ""];
  for (let n = 2; ; n++) if (!names.has(`${base} ${n}${ext}`)) return `${base} ${n}${ext}`;
}

export function assetNameProblem(project: Project, id: string, name: string): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a name.";
  if (/[\\/:*?"<>|]/.test(trimmed)) return "A name can't have \\ / : * ? \" < > or |.";
  if (assetsOf(project).some((a) => a.id !== id && a.name === trimmed))
    return `There's already an asset named ${trimmed}.`;
  return undefined;
}

/** Every node prop that points at this asset, set back to empty. */
export function clearAssetRefs(root: SceneNode, id: string): SceneNode {
  const ref = assetRef(id);
  let changed = false;
  const props = Object.fromEntries(
    Object.entries(root.props).map(([k, v]) => {
      if (v !== ref) return [k, v];
      changed = true;
      return [k, ""];
    }),
  );
  const children = root.children.map((c) => clearAssetRefs(c, id));
  const childChanged = children.some((c, i) => c !== root.children[i]);
  if (!changed && !childChanged) return root;
  return { ...root, props: changed ? props : root.props, children };
}

/** Every prop, and every item of a list prop like an Animation's frames, that points at `from` points at `to`. */
export function replaceAssetRefs(root: SceneNode, from: string, to: string): SceneNode {
  const old = assetRef(from);
  const ref = assetRef(to);
  let changed = false;
  const props = Object.fromEntries(
    Object.entries(root.props).map(([k, v]) => {
      if (v === old) {
        changed = true;
        return [k, ref];
      }
      if (Array.isArray(v) && v.includes(old)) {
        changed = true;
        return [k, v.map((item) => (item === old ? ref : item))];
      }
      return [k, v];
    }),
  );
  const children = root.children.map((c) => replaceAssetRefs(c, from, to));
  const childChanged = children.some((c, i) => c !== root.children[i]);
  if (!changed && !childChanged) return root;
  return { ...root, props: changed ? props : root.props, children };
}

// Bytes live in IndexedDB, keyed by project and asset id: localStorage is too small for images.

const DB = "sprocket-assets";
const STORE = "files";
const keyOf = (workspace: string, id: string) => `${workspace}/${id}`;
const rangeOf = (workspace: string) => IDBKeyRange.bound(`${workspace}/`, `${workspace}/￿`);

let db: Promise<IDBDatabase> | undefined;

function database() {
  db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => {
      db = undefined;
      reject(open.error);
    };
  });
  return db;
}

async function request<T>(
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const store = (await database()).transaction(STORE, mode).objectStore(STORE);
  return new Promise<T>((resolve, reject) => {
    const req = run(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putAssetBytes(workspace: string, id: string, blob: Blob) {
  const key = keyOf(workspace, id);
  await request("readwrite", (s) => s.put(blob, key));
  const cached = urls.get(key);
  if (cached && !(await cached.url)) urls.delete(key);
}

// An exported page carries its images, so it keeps them here instead of in the browser's storage.
const held = new Map<string, Blob>();
export function holdAssetBytes(workspace: string, id: string, blob: Blob) {
  held.set(keyOf(workspace, id), blob);
}

export async function getAssetBytes(workspace: string, id: string): Promise<Blob | undefined> {
  const kept = held.get(keyOf(workspace, id));
  if (kept) return kept;
  try {
    const stored = await request<Blob | undefined>("readonly", (s) => s.get(keyOf(workspace, id)));
    if (stored) return stored;
  } catch {}
  const blob = await templateAsset(id);
  // Kept with the project, so it opens offline next time.
  if (blob) void putAssetBytes(workspace, id, blob).catch(() => {});
  return blob;
}

export async function removeAllAssets(workspace: string) {
  try {
    await request("readwrite", (s) => s.delete(rangeOf(workspace)));
  } catch {}
}

export async function copyAssets(from: string, to: string, ids: string[]) {
  for (const id of ids) {
    const blob = await getAssetBytes(from, id);
    if (blob) await putAssetBytes(to, id, blob);
  }
}

/** Drops stored bytes nothing points at any more: not the project, its timeline or its commits. */
export async function pruneAssets(workspace: string, projects: Project[]) {
  const keep = new Set(projects.flatMap((p) => assetsOf(p).map((a) => keyOf(workspace, a.id))));
  try {
    const keys = await request("readonly", (s) => s.getAllKeys(rangeOf(workspace)));
    for (const key of keys)
      if (typeof key === "string" && !keep.has(key))
        await request("readwrite", (s) => s.delete(key));
  } catch {}
}

// One object URL per stored image, shared by everything showing it, revoked a while after the
// last one stops (so a node that re-mounts doesn't flicker).

interface UrlEntry {
  users: number;
  url: Promise<string | undefined>;
  /** The URL once it's ready, an image already decoded, so a re-mount draws it on its first frame. */
  ready?: string;
  revoke?: ReturnType<typeof setTimeout>;
}
const urls = new Map<string, UrlEntry>();

async function urlOf(workspace: string, id: string, entry: UrlEntry) {
  const stored = await getAssetBytes(workspace, id);
  if (!stored) return undefined;
  const blob = await drawable(stored);
  const url = URL.createObjectURL(blob);
  if (blob.type.startsWith("image/") && typeof Image !== "undefined") {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {});
  }
  entry.ready = url;
  return url;
}

export function acquireAssetUrl(workspace: string, id: string): Promise<string | undefined> {
  const key = keyOf(workspace, id);
  let entry = urls.get(key);
  if (!entry) {
    const fresh: UrlEntry = { users: 0, url: Promise.resolve(undefined) };
    fresh.url = urlOf(workspace, id, fresh);
    entry = fresh;
    urls.set(key, entry);
  }
  clearTimeout(entry.revoke);
  entry.users++;
  return entry.url;
}

/** A stored image's URL if it's already loaded and decoded; undefined while it isn't. */
export function peekAssetUrl(workspace: string, id: string): string | undefined {
  return urls.get(keyOf(workspace, id))?.ready;
}

/** Loads and decodes stored images ahead of drawing them; holds them until the returned release. */
export function preloadAssets(workspace: string, ids: string[]) {
  const done = Promise.all(ids.map((id) => acquireAssetUrl(workspace, id)));
  return { done, release: () => ids.forEach((id) => releaseAssetUrl(workspace, id)) };
}

export function releaseAssetUrl(workspace: string, id: string) {
  const key = keyOf(workspace, id);
  const entry = urls.get(key);
  if (!entry || --entry.users > 0) return;
  entry.revoke = setTimeout(() => {
    urls.delete(key);
    void entry.url.then((url) => url && URL.revokeObjectURL(url));
  }, 30_000);
}

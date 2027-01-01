import { b } from "@sprocket/lang";
import { isRecord } from "../../isRecord.ts";
import { extensionOf, fontTypeOf, imageTypeOf, soundTypeOf } from "../assets.ts";
import type { AssetFiles } from "../files.ts";
import { fromJson, toJson } from "../json.ts";
import { migrateProject } from "../migrate.ts";
import {
  SCHEMA,
  type Asset,
  type BaseNode,
  type Folder,
  type NodeScript,
  type Project,
  type Scene,
  type SceneNode,
  type ScriptFile,
  type StyleFile,
} from "../model.ts";
import { compareOrder, orderKeys } from "./order.ts";

/** A project's files by path: JSON as text, uploaded files as bytes. */
export type TreeFiles = Record<string, string | Uint8Array>;

export const MANIFEST = "sprocket.json";
export const SCRIPT_SUFFIX = ".blocks.json";
export const STYLE_SUFFIX = ".style.json";
export const NODE_SUFFIX = ".node.json";
export const ASSET_SUFFIX = ".asset.json";
export const ASSET_DIR = "assets/";
const SCENE_FILE = "scene.json";
const FOLDER_FILE = "folder.json";
const BASE_FILE = "base.json";

export type EntryKind =
  | "project"
  | "scene"
  | "node"
  | "folder"
  | "script"
  | "style"
  | "asset"
  | "base"
  | "baseScript";

/** What a path holds, or nothing when it isn't one the project writes, like a README. */
export function kindOfPath(path: string): EntryKind | "bytes" | undefined {
  if (path === MANIFEST) return "project";
  if (/^assets\/[^/]+\.asset\.json$/.test(path)) return "asset";
  if (path.startsWith(ASSET_DIR)) return "bytes";
  if (/^scenes\/[^/]+\/scene\.json$/.test(path)) return "scene";
  if (/^scenes\/[^/]+\/[^/]+\.node\.json$/.test(path)) return "node";
  if (/^bases\/[^/]+\/base\.json$/.test(path)) return "base";
  if (/^bases\/[^/]+\/[^/]+\.blocks\.json$/.test(path)) return "baseScript";
  if (/^files\/.+\/folder\.json$/.test(path)) return "folder";
  if (/^files\/.+\.blocks\.json$/.test(path)) return "script";
  if (/^files\/.+\.style\.json$/.test(path)) return "style";
  return undefined;
}

export const isProjectFile = (path: string) => kindOfPath(path) !== undefined;

/** Whether git and the diff view should leave a path's bytes alone. */
export const isBinaryPath = (path: string) => kindOfPath(path) === "bytes";

/** Whether a path from a zip stays inside the project. */
export const isSafePath = (path: string) =>
  !path.includes("\\") &&
  path
    .split("/")
    .every((part) => part !== "" && part !== "." && part !== ".." && part !== "__proto__");

/** One of the project's files, read. */
export interface Entry {
  /** The same for the same thing in every version of the project, wherever its file is. */
  key: string;
  kind: EntryKind;
  path: string;
  id: string;
  data: Record<string, unknown>;
  /** A node's scene id, or a base script's class. */
  scope: string;
  /** An asset's own bytes. */
  bytes?: Uint8Array;
}

export class TreeError extends Error {}
export class NewerProjectError extends TreeError {}

const json = (value: unknown) => `${toJson(value, 2)}\n`;

const dirOf = (path: string) => path.slice(0, path.lastIndexOf("/"));
const lastOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}
const byPath = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const text = (value: string | Uint8Array) =>
  typeof value === "string" ? value : new TextDecoder().decode(value);

function readJson(files: TreeFiles, path: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = fromJson<unknown>(text(files[path]!));
  } catch {
    // Said below.
  }
  if (!isRecord(value))
    throw new TreeError(`${path} isn't valid JSON. Fix it or discard the change.`);
  return value;
}

const keyFor = (kind: EntryKind, id: string, scope: string) =>
  kind === "node" || kind === "baseScript" ? `${kind}:${scope}/${id}` : `${kind}:${id}`;

const nameInPath = (kind: EntryKind, path: string) =>
  kind === "scene" || kind === "folder" || kind === "base"
    ? lastOf(dirOf(path))
    : lastOf(path).replace(/\.(?:node|blocks|style|asset)\.json$/, "");

/**
 * Every project file, read, with missing or repeated ids made whole. `skipBroken` leaves out what
 * isn't JSON; without it, that throws a TreeError with the path.
 */
export function readEntries(files: TreeFiles, skipBroken = false): Entry[] {
  const entries: Entry[] = [];
  const used = new Map<EntryKind, Set<string>>();
  const paths = Object.keys(files)
    .filter((path) => {
      const kind = kindOfPath(path);
      return kind !== undefined && kind !== "bytes";
    })
    .sort(byPath);

  const read = (path: string, kind: EntryKind) => {
    let data: Record<string, unknown>;
    try {
      data = readJson(files, path);
    } catch (error) {
      if (skipBroken) return undefined;
      throw error;
    }
    const name = nameInPath(kind, path);
    const given = typeof data.id === "string" && data.id ? data.id : `${kind}-${name}`;
    const taken = used.get(kind) ?? new Set();
    used.set(kind, taken);
    let id = given;
    // A copied file has the id of the one it was copied from.
    for (let n = 2; taken.has(id); n++) id = `${given}-${n}`;
    taken.add(id);
    const entry: Entry = {
      key: "",
      kind,
      path,
      id,
      scope: "",
      data: { ...data, id, ...(typeof data.name !== "string" && { name }) },
    };
    entries.push(entry);
    return { entry, given };
  };
  const keyed = (entry: Entry, scope = "") => {
    entry.scope = scope;
    entry.key = keyFor(entry.kind, entry.id, scope);
  };

  const sceneOf = new Map<string, string>();
  const classOf = new Map<string, string>();
  for (const path of paths) {
    const kind = kindOfPath(path) as EntryKind;
    if (kind === "node" || kind === "baseScript") continue;
    if (kind === "project") {
      let data: Record<string, unknown>;
      try {
        data = readJson(files, path);
      } catch (error) {
        if (skipBroken) continue;
        throw error;
      }
      entries.push({ key: "project", kind, path, id: "", scope: "", data });
      continue;
    }
    const got = read(path, kind);
    if (!got) continue;
    const { entry } = got;
    keyed(entry);
    if (kind === "scene") sceneOf.set(dirOf(path), entry.id);
    if (kind === "base") {
      const type = typeof entry.data.type === "string" ? entry.data.type : nameInPath(kind, path);
      entry.data.type = type;
      entry.key = `base:${type}`;
      classOf.set(dirOf(path), type);
    }
    if (kind === "asset") {
      const bytes = files[path.slice(0, -ASSET_SUFFIX.length)];
      if (bytes !== undefined)
        entry.bytes = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
    }
  }

  const copied = new Map<string, Map<string, string>>();
  for (const path of paths) {
    const kind = kindOfPath(path);
    if (kind !== "node" && kind !== "baseScript") continue;
    const got = read(path, kind);
    if (!got) continue;
    const { entry, given } = got;
    const dir = dirOf(path);
    if (kind === "node") {
      // Its scene's file can be gone after a merge; its nodes still show, in a scene like it.
      keyed(entry, sceneOf.get(dir) ?? `scene-${lastOf(dir)}`);
      const ids = copied.get(dir) ?? new Map<string, string>();
      copied.set(dir, ids);
      if (!ids.has(given)) ids.set(given, entry.id);
    } else keyed(entry, classOf.get(dir) ?? lastOf(dir));
  }
  for (const entry of entries) {
    if (entry.kind !== "node" || typeof entry.data.parent !== "string") continue;
    const parent = copied.get(dirOf(entry.path))?.get(entry.data.parent);
    if (parent !== undefined) entry.data.parent = parent;
  }
  return entries;
}

/** Where each thing is in a version of the project, so writing it again changes as little as it can. */
export type TreeIndex = Map<
  string,
  {
    path: string;
    name: string | undefined;
    order: string | undefined;
    parent: string | undefined;
    text: string;
  }
>;

export function indexEntries(entries: Entry[], files: TreeFiles = {}): TreeIndex {
  return new Map(
    entries.map((e) => [
      e.key,
      {
        path: e.path,
        name: typeof e.data.name === "string" ? e.data.name : undefined,
        order: typeof e.data.order === "string" ? e.data.order : undefined,
        parent: typeof e.data.parent === "string" ? e.data.parent : undefined,
        text: files[e.path] === undefined ? "" : text(files[e.path]!),
      },
    ]),
  );
}

export const indexFiles = (files: TreeFiles) => indexEntries(readEntries(files, true), files);

const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i;

/** A name every file system takes. */
export function safeName(name: string) {
  const clean = Array.from(name.replace(/[\\/:*?"<>|\p{Cc}\p{Cs}]/gu, "-"))
    .slice(0, 80)
    .join("")
    .trim()
    .replace(/^\.+/, "")
    .replace(/[. ]+$/, "")
    .trim();
  return !clean ? "untitled" : RESERVED.test(clean) ? `${clean}-` : clean;
}

// A folder can't have the name of a file beside it.
const safeFolder = (name: string) => safeName(name).replace(/\.json$/i, "-json");

const typeByName = (name: string) => {
  const file = { name, type: "" };
  return imageTypeOf(file) ?? soundTypeOf(file) ?? fontTypeOf(file);
};

/** An asset's file name in two parts, with an extension that says its type. */
function assetName(asset: Asset): { stem: string; suffix: string } {
  const name = safeName(asset.name);
  const dot = name.lastIndexOf(".");
  return dot > 0 && typeByName(name) === asset.type
    ? { stem: name.slice(0, dot), suffix: name.slice(dot) }
    : { stem: name, suffix: `.${extensionOf(asset.type)}` };
}

interface Named {
  key: string;
  name: string;
  stem: string;
}

/** A file name for each item in one folder. Items keep the ones they had while those still fit. */
function fileNames(items: Named[], stemsOf: (item: Named) => (string | undefined)[]) {
  const names = new Map<string, string>();
  const taken = new Set<string>();
  const take = (key: string, name: string) => {
    if (taken.has(name.toLowerCase())) return false;
    taken.add(name.toLowerCase());
    names.set(key, name);
    return true;
  };
  for (const item of items)
    for (const had of stemsOf(item)) {
      const { key, stem } = item;
      if (had === undefined || !had.startsWith(stem) || !/^(?: \d+)?$/.test(had.slice(stem.length)))
        continue;
      if (take(key, had)) break;
    }
  for (const { key, stem } of items)
    for (let n = 1; !names.has(key); n++) take(key, n === 1 ? stem : `${stem} ${n}`);
  return names;
}

/**
 * The project as files (ADR 0018), one for each node, so two people's changes rarely meet in one.
 * `known` is earlier versions, the last commit first: what's still in order keeps its order key and
 * file name.
 */
export function projectToFiles(
  project: Project,
  assets: AssetFiles = {},
  ...known: TreeIndex[]
): TreeFiles {
  const files: TreeFiles = {};
  const {
    schema: _,
    name,
    type,
    scenes,
    bases = [],
    assets: assetList = [],
    files: scripts = [],
    styles = [],
    folders = [],
    ...rest
  } = project;
  files[MANIFEST] = json({ schema: SCHEMA, name, type, ...rest });

  const ordersOf = (
    kind: EntryKind,
    ids: string[],
    scope = "",
    parent?: string,
    sameParent = false,
  ) =>
    orderKeys(
      ids,
      ...known.map((index) => (id: string) => {
        const was = index.get(keyFor(kind, id, scope));
        return was && (!sameParent || was.parent === parent) ? was.order : undefined;
      }),
    );
  const namesOf = (items: Named[], stem: (path: string) => string) =>
    fileNames(items, ({ key, name: now }) =>
      known.map((index) => {
        const was = index.get(key);
        return was?.name === now ? stem(was.path) : undefined;
      }),
    );
  const put = (path: string, item: { id: string; name: string }, more: object) => {
    const { id, name: itemName, ...fields } = item;
    files[path] = json({ id, name: itemName, ...more, ...fields });
  };

  const sceneOrders = ordersOf(
    "scene",
    scenes.map((s) => s.id),
  );
  const sceneNames = namesOf(
    scenes.map((s) => ({ key: `scene:${s.id}`, name: s.name, stem: safeName(s.name) })),
    (path) => lastOf(dirOf(path)),
  );
  scenes.forEach((scene, i) => {
    const { root, ...own } = scene;
    const dir = `scenes/${sceneNames.get(`scene:${scene.id}`)}`;
    put(`${dir}/${SCENE_FILE}`, own, { order: sceneOrders[i] });
    const nodes: { node: SceneNode; place: object }[] = [];
    const visit = (node: SceneNode, place: object) => {
      nodes.push({ node, place });
      const ids = node.children.map((c) => c.id);
      const orders = ordersOf("node", ids, scene.id, node.id, true);
      node.children.forEach((c, at) => visit(c, { parent: node.id, order: orders[at] }));
    };
    if (root) visit(root, {});
    const nodeKey = (node: SceneNode) => keyFor("node", node.id, scene.id);
    const names = namesOf(
      nodes.map(({ node }) => ({ key: nodeKey(node), name: node.name, stem: safeName(node.name) })),
      (path) => lastOf(path).slice(0, -NODE_SUFFIX.length),
    );
    for (const { node, place } of nodes) {
      const { children: __, type: nodeType, ...own } = node;
      put(`${dir}/${names.get(nodeKey(node))}${NODE_SUFFIX}`, own, { type: nodeType, ...place });
    }
  });

  const folderIds = new Set(folders.map((f) => f.id));
  const folderDirs = new Map<string, string>();
  const nameFolders = (parent: string | undefined, dir: string) => {
    const inside = folders.filter(
      (f) =>
        !folderDirs.has(f.id) &&
        (parent === undefined
          ? f.parent === undefined || !folderIds.has(f.parent)
          : f.parent === parent),
    );
    const names = namesOf(
      inside.map((f) => ({ key: `folder:${f.id}`, name: f.name, stem: safeFolder(f.name) })),
      (path) => lastOf(dirOf(path)),
    );
    for (const f of inside) folderDirs.set(f.id, `${dir}/${names.get(`folder:${f.id}`)}`);
    for (const f of inside) nameFolders(f.id, folderDirs.get(f.id)!);
  };
  nameFolders(undefined, "files");
  // Folders in a loop aren't inside anything.
  folders.forEach((f) => {
    if (!folderDirs.has(f.id))
      folderDirs.set(f.id, `files/${safeFolder(f.name)}-${safeName(f.id)}`);
  });
  const folderOrders = ordersOf(
    "folder",
    folders.map((f) => f.id),
  );
  folders.forEach((f, i) =>
    put(`${folderDirs.get(f.id)}/${FOLDER_FILE}`, f, { order: folderOrders[i] }),
  );

  const putFiles = (kind: "script" | "style", items: (ScriptFile | StyleFile)[]) => {
    const suffix = kind === "script" ? SCRIPT_SUFFIX : STYLE_SUFFIX;
    const orders = ordersOf(
      kind,
      items.map((f) => f.id),
    );
    const dirs = groupBy(items, (f) => folderDirs.get(f.folder ?? "") ?? "files");
    const paths = new Map<string, string>();
    for (const [dir, inside] of dirs) {
      const names = namesOf(
        inside.map((f) => ({ key: `${kind}:${f.id}`, name: f.name, stem: safeName(f.name) })),
        (path) => lastOf(path).slice(0, -suffix.length),
      );
      for (const f of inside) paths.set(f.id, `${dir}/${names.get(`${kind}:${f.id}`)}${suffix}`);
    }
    items.forEach((f, i) => put(paths.get(f.id)!, f, { order: orders[i] }));
  };
  putFiles("script", scripts);
  putFiles("style", styles);

  const baseOrders = ordersOf(
    "base",
    bases.map((base) => base.type),
  );
  const baseNames = namesOf(
    bases.map((base) => ({ key: `base:${base.type}`, name: base.name, stem: safeName(base.type) })),
    (path) => lastOf(dirOf(path)),
  );
  bases.forEach((base, i) => {
    const { scripts: own, type: baseType, ...fields } = base;
    const dir = `bases/${baseNames.get(`base:${base.type}`)}`;
    put(`${dir}/${BASE_FILE}`, fields, {
      type: baseType,
      order: baseOrders[i],
      ...(own && !own.length && { scripts: [] }),
    });
    const scriptKey = (s: NodeScript) => keyFor("baseScript", s.id, baseType);
    const orders = ordersOf("baseScript", own?.map((s) => s.id) ?? [], baseType);
    const names = namesOf(
      own?.map((s) => ({ key: scriptKey(s), name: s.name, stem: safeName(s.name) })) ?? [],
      (path) => lastOf(path).slice(0, -SCRIPT_SUFFIX.length),
    );
    own?.forEach((s, at) =>
      put(`${dir}/${names.get(scriptKey(s))}${SCRIPT_SUFFIX}`, s, { order: orders[at] }),
    );
  });

  const assetOrders = ordersOf(
    "asset",
    assetList.map((a) => a.id),
  );
  const assetParts = new Map(assetList.map((a) => [a.id, assetName(a)]));
  const assetPaths = new Map<string, string>();
  for (const [suffix, inside] of groupBy(assetList, (a) =>
    assetParts.get(a.id)!.suffix.toLowerCase(),
  )) {
    const names = namesOf(
      inside.map((a) => ({ key: `asset:${a.id}`, name: a.name, stem: assetParts.get(a.id)!.stem })),
      (path) => lastOf(path).slice(0, -(suffix.length + ASSET_SUFFIX.length)),
    );
    for (const a of inside)
      assetPaths.set(
        a.id,
        `${ASSET_DIR}${names.get(`asset:${a.id}`)}${assetParts.get(a.id)!.suffix}`,
      );
  }
  assetList.forEach((asset, i) => {
    const path = assetPaths.get(asset.id)!;
    put(`${path}${ASSET_SUFFIX}`, asset, { order: assetOrders[i] });
    const bytes = assets[asset.id];
    if (bytes instanceof Uint8Array) files[path] = bytes;
  });
  return files;
}

const EMPTY_PROGRAM = b.program({});

const orderOf = (data: Record<string, unknown>) =>
  typeof data.order === "string" ? { order: data.order } : {};

function inOrder(entries: Entry[], kind: EntryKind) {
  return entries
    .filter((e) => e.kind === kind)
    .sort((a, z) =>
      compareOrder({ id: a.id, ...orderOf(a.data) }, { id: z.id, ...orderOf(z.data) }),
    );
}

function withoutOrder(entry: Entry): Record<string, unknown> {
  const { order: _, ...data } = entry.data;
  return data;
}

const recordOr = (value: unknown) => (isRecord(value) ? value : {});

const asScript = (entry: Entry) => {
  const data = withoutOrder(entry);
  return { ...data, program: isRecord(data.program) ? data.program : EMPTY_PROGRAM };
};

/** Things inside each other (folders, subscenes) with loops cut, so all of them show somewhere. */
function withoutLoops<T extends { id: string; parent?: string }>(items: T[]): T[] {
  const parents = new Map(items.map((i) => [i.id, i.parent]));
  return items.map((item) => {
    const seen = new Set([item.id]);
    for (let at = parents.get(item.id); at !== undefined; at = parents.get(at)) {
      if (at === item.id) {
        parents.set(item.id, undefined);
        const { parent: _, ...free } = item;
        return free as T;
      }
      if (seen.has(at)) break;
      seen.add(at);
    }
    return item;
  });
}

/**
 * One tree from a scene's node files. After a merge, a node's parent can be gone, or two nodes can
 * be inside each other: those go last in the root, sorted the same way every time.
 */
function treeOf(entries: Entry[], known: { scripts: Set<string>; styles: Set<string> }) {
  const sorted = inOrder(entries, "node");
  const nodes = new Map<string, SceneNode>();
  const parents = new Map<string, string | undefined>();
  for (const entry of sorted) {
    const { parent, children: _, ...data } = withoutOrder(entry);
    const only = (field: "scripts" | "styles") =>
      Array.isArray(data[field]) && {
        [field]: data[field].filter((id) => known[field].has(id as string)),
      };
    nodes.set(entry.id, {
      ...data,
      ...(typeof data.type !== "string" && { type: "Node" }),
      props: recordOr(data.props),
      ...only("scripts"),
      ...only("styles"),
      children: [],
    } as unknown as SceneNode);
    parents.set(entry.id, typeof parent === "string" ? parent : undefined);
  }
  const ids = [...nodes.keys()];
  const top = ids.filter((id) => parents.get(id) === undefined);
  const strays = ids.filter((id) => parents.get(id) !== undefined && !nodes.has(parents.get(id)!));
  const rootId = [...top, ...strays, ...ids][0];
  if (rootId === undefined) return null;
  const inside = groupBy(ids, (id) => parents.get(id) ?? "");
  const placed = new Set([rootId]);
  const place = (id: string) => {
    for (const child of inside.get(id) ?? [])
      if (!placed.has(child)) {
        placed.add(child);
        nodes.get(id)!.children.push(nodes.get(child)!);
        place(child);
      }
  };
  place(rootId);
  const adopt = (id: string) => {
    if (placed.has(id)) return;
    placed.add(id);
    nodes.get(rootId)!.children.push(nodes.get(id)!);
    place(id);
  };
  [...top, ...strays, ...ids].forEach(adopt);
  return nodes.get(rootId)!;
}

/** The project that these files make, whatever a merge left in them. */
export function entriesToProject(entries: Entry[]): { project: Project; assets: AssetFiles } {
  const manifest = entries.find((e) => e.kind === "project");
  if (!manifest) throw new TreeError(`${MANIFEST} is missing.`);
  const {
    schema,
    scenes: _scenes,
    bases: _bases,
    assets: _assets,
    files: _files,
    styles: _styles,
    folders: _folders,
    ...meta
  } = manifest.data;
  if (typeof schema === "number" && schema > SCHEMA)
    throw new NewerProjectError("This was made by a newer Sprocket. Refresh to update.");

  const files = inOrder(entries, "script").map((e) => asScript(e) as unknown as ScriptFile);
  const styles = inOrder(entries, "style").map((e): StyleFile => {
    const data = withoutOrder(e);
    return { ...data, props: recordOr(data.props) } as unknown as StyleFile;
  });
  const folders = withoutLoops(
    inOrder(entries, "folder").map((e) => withoutOrder(e) as unknown as Folder),
  );
  const assets = inOrder(entries, "asset");

  const known = {
    scripts: new Set(files.map((f) => f.id)),
    styles: new Set(styles.map((s) => s.id)),
  };
  const nodesIn = groupBy(
    entries.filter((e) => e.kind === "node"),
    (e) => e.scope,
  );
  const scenes = inOrder(entries, "scene").map((e): Scene => {
    const data = withoutOrder(e);
    return {
      ...data,
      settings: recordOr(data.settings),
      root: treeOf(nodesIn.get(e.id) ?? [], known),
    } as unknown as Scene;
  });
  const sceneIds = new Set(scenes.map((s) => s.id));
  for (const [id, nodes] of nodesIn)
    if (!sceneIds.has(id))
      scenes.push({
        id,
        name: lastOf(dirOf(nodes[0]!.path)),
        settings: {},
        root: treeOf(nodes, known),
      });

  const scriptsOn = groupBy(inOrder(entries, "baseScript"), (e) => e.scope);
  const classes = new Set<string>();
  const bases = inOrder(entries, "base").flatMap((e): BaseNode[] => {
    const data = withoutOrder(e);
    const type = data.type as string;
    if (classes.has(type)) return [];
    classes.add(type);
    const own = scriptsOn.get(type);
    scriptsOn.delete(type);
    const base = {
      ...data,
      props: recordOr(data.props),
      children: Array.isArray(data.children) ? data.children : [],
      ...(own && { scripts: own.map(asScript) }),
    };
    return [base as unknown as BaseNode];
  });
  for (const [type, own] of scriptsOn)
    bases.push({
      id: `base-${type}`,
      type,
      name: type,
      props: {},
      children: [],
      scripts: own.map(asScript),
    } as unknown as BaseNode);

  const project = migrateProject({
    ...meta,
    name: typeof meta.name === "string" ? meta.name : "Untitled",
    settings: recordOr(meta.settings),
    scenes: withoutLoops(scenes),
    ...(bases.length && { bases }),
    ...(files.length && { files }),
    ...(styles.length && { styles }),
    ...(folders.length && { folders }),
    ...(assets.length && { assets: assets.map((e) => withoutOrder(e) as unknown as Asset) }),
  } as unknown as Project);
  return {
    project,
    assets: Object.fromEntries(assets.flatMap((e) => (e.bytes ? [[e.id, e.bytes]] : []))),
  };
}

/** Back from files: the inverse of `projectToFiles`. */
export const filesToProject = (files: TreeFiles) => entriesToProject(readEntries(files));

/** A file in people's words: "Player" in "Main", not a path. */
export interface FileLabel {
  name: string;
  /** Its scene or folders. */
  place: string;
  kind: EntryKind | "bytes" | "other";
}

export function fileLabel(path: string): FileLabel {
  const kind = kindOfPath(path);
  const inside = dirOf(path).split("/").slice(1).join("/");
  switch (kind) {
    case "project":
      return { name: "Project Settings", place: "", kind };
    case "scene":
      return { name: inside, place: "Scenes", kind };
    case "node":
      return { name: nameInPath(kind, path), place: inside, kind };
    case "script":
      return { name: `${nameInPath(kind, path)}.ts`, place: inside, kind };
    case "baseScript":
      return { name: `${nameInPath(kind, path)}.ts`, place: `Every ${inside}`, kind };
    case "base":
      return { name: `Every ${inside}`, place: "", kind };
    case "style":
      return { name: `${nameInPath(kind, path)}.style`, place: inside, kind };
    case "folder":
      return {
        name: lastOf(inside),
        place: inside.includes("/") ? dirOf(inside) : "Folders",
        kind,
      };
    case "asset":
      return { name: nameInPath(kind, path), place: "Assets", kind };
    case "bytes":
      return { name: path.slice(ASSET_DIR.length), place: "Assets", kind };
    default:
      return { name: lastOf(path), place: path.includes("/") ? dirOf(path) : "", kind: "other" };
  }
}

/** What a changed file is in the project, for showing its diff in words or as code. */
export function fileTarget(path: string, content: string | Uint8Array | undefined) {
  const kind = kindOfPath(path);
  const shown = kind === "baseScript" ? "script" : kind;
  if (shown !== "script" && shown !== "style" && shown !== "node" && shown !== "scene")
    return undefined;
  if (content === undefined) return undefined;
  try {
    const { id } = fromJson<{ id?: unknown }>(text(content));
    return typeof id === "string" ? { kind: shown, id } : undefined;
  } catch {
    return undefined;
  }
}

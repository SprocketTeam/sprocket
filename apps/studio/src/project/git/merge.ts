import { isRecord } from "../../isRecord.ts";
import { freeAssetName } from "../assets.ts";
import type { AssetFiles } from "../files.ts";
import { freshScriptName, uniqueSceneName, type Project } from "../model.ts";
import { freshStyleName } from "../styles.ts";
import {
  entriesToProject,
  fileLabel,
  indexEntries,
  isProjectFile,
  projectToFiles,
  readEntries,
  type Entry,
  type TreeFiles,
} from "./tree.ts";

export interface MergeOutcome {
  files: TreeFiles;
  /** What both sides changed in ways that don't fit together, named for people. */
  conflicts: string[];
}

export type MergeTrees = (base: TreeFiles, ours: TreeFiles, theirs: TreeFiles) => MergeOutcome;

function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a instanceof Uint8Array && b instanceof Uint8Array)
    return a.length === b.length && a.every((byte, i) => byte === b[i]);
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((item, i) => same(item, b[i]));
  if (!isRecord(a) || !isRecord(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && same(a[key], b[key]))
  );
}

/** Raised where both sides changed the same thing differently. */
class Conflict extends Error {}

/** The three versions of one value as one; undefined is "not there". */
function mergeValue(base: unknown, ours: unknown, theirs: unknown): unknown {
  if (same(ours, theirs) || same(base, theirs)) return ours;
  if (same(base, ours)) return theirs;
  if (Array.isArray(ours) && Array.isArray(theirs))
    return mergeList(Array.isArray(base) ? base : [], ours, theirs);
  if (isRecord(ours) && isRecord(theirs)) {
    const was = isRecord(base) ? base : {};
    // Two different blocks or types don't mix.
    for (const tag of ["kind", "id"])
      if (!same(ours[tag], theirs[tag]) || (isRecord(base) && !same(was[tag], ours[tag])))
        throw new Conflict();
    return mergeFields(was, ours, theirs);
  }
  throw new Conflict();
}

const mergeFields = (
  base: Record<string, unknown>,
  ours: Record<string, unknown>,
  theirs: Record<string, unknown>,
) =>
  Object.fromEntries(
    [...new Set([...Object.keys(ours), ...Object.keys(theirs)])]
      .map((key) => [key, mergeValue(base[key], ours[key], theirs[key])] as const)
      .filter(([, value]) => value !== undefined),
  );

/** A list whose items can be told apart: texts, or things with ids. */
function byId(list: unknown[]): Map<string, unknown> {
  const items = new Map<string, unknown>();
  for (const item of list) {
    const id = typeof item === "string" ? item : isRecord(item) ? item.id : undefined;
    if (typeof id !== "string" || items.has(id)) throw new Conflict();
    items.set(id, item);
  }
  return items;
}

function mergeList(base: unknown[], ours: unknown[], theirs: unknown[]): unknown[] {
  const [was, mine, other] = [byId(base), byId(ours), byId(theirs)];
  const texts = [...ours, ...theirs].every((item) => typeof item === "string");
  const merged = new Map<string, unknown>();
  for (const id of new Set([...mine.keys(), ...other.keys()])) {
    if (mine.has(id) && other.has(id))
      merged.set(id, mergeValue(was.get(id), mine.get(id), other.get(id)));
    else {
      const left = mine.has(id) ? mine.get(id) : other.get(id);
      if (!was.has(id)) merged.set(id, left);
      else if (!same(left, was.get(id))) throw new Conflict();
    }
  }
  if (texts) {
    // An edited text is one gone and one new, so two edits of the same one look like this.
    const added = (side: Map<string, unknown>) => [...side.keys()].filter((id) => !was.has(id));
    const [a, z] = [added(mine), added(other)];
    const replaced = [...was.keys()].some((id) => !mine.has(id) && !other.has(id));
    if (replaced && a.length && z.length && !same(a, z)) throw new Conflict();
  }
  const kept = (side: Map<string, unknown>, among: Map<string, unknown>) =>
    [...side.keys()].filter((id) => was.has(id) && among.has(id));
  const moved = (side: Map<string, unknown>) => !same(kept(side, was), kept(was, side));
  const shared = (side: Map<string, unknown>) =>
    [...side.keys()].filter((id) => mine.has(id) && other.has(id));
  if (moved(mine) && moved(other) && !same(shared(mine), shared(other))) throw new Conflict();
  const [first, second] = moved(other) && !moved(mine) ? [other, mine] : [mine, other];
  const order = [...first.keys()].filter((id) => merged.has(id));
  let after = -1;
  for (const id of second.keys()) {
    if (!merged.has(id)) continue;
    const at = order.indexOf(id);
    if (at >= 0) after = at;
    else order.splice(++after, 0, id);
  }
  return order.map((id) => merged.get(id));
}

function repeatsAnId(value: unknown, seen = new Set<string>()): boolean {
  if (Array.isArray(value)) return value.some((item) => repeatsAnId(item, seen));
  if (!isRecord(value)) return false;
  if (typeof value.id === "string") {
    if (seen.has(value.id)) return true;
    seen.add(value.id);
  }
  return Object.values(value).some((item) => repeatsAnId(item, seen));
}

const without = (data: Record<string, unknown>, ...fields: string[]) =>
  Object.fromEntries(Object.entries(data).filter(([key]) => !fields.includes(key)));

/** Where a node or file sits. Moving it and editing it don't clash; moving it to two places does. */
function mergePlace(
  base: Record<string, unknown> | undefined,
  ours: Record<string, unknown>,
  theirs: Record<string, unknown>,
) {
  const place = (from: Record<string, unknown>) =>
    Object.fromEntries(["parent", "order"].flatMap((k) => (k in from ? [[k, from[k]]] : [])));
  if (same(ours.parent, theirs.parent))
    return place(base && same(base.order, ours.order) ? theirs : ours);
  if (base && same(base.parent, ours.parent)) return place(theirs);
  if (base && same(base.parent, theirs.parent)) return place(ours);
  throw new Conflict();
}

/** Where blocks sit on the canvas, which isn't worth stopping a merge for: ours wins. */
function mergeLayout(base: unknown, ours: unknown, theirs: unknown) {
  if (!isRecord(ours) || !isRecord(theirs)) return ours ?? theirs;
  const was = isRecord(base) ? base : {};
  return Object.fromEntries(
    [...new Set([...Object.keys(ours), ...Object.keys(theirs)])].flatMap((key) => {
      const left = same(was[key], ours[key]) ? theirs[key] : ours[key];
      return left === undefined ? [] : [[key, left]];
    }),
  );
}

function mergeEntry(base: Entry | undefined, ours: Entry, theirs: Entry): Entry {
  const [was, mine, other] = [base?.data, ours.data, theirs.data];
  const apart = ["parent", "order", "layout"];
  const fields = mergeFields(
    without(was ?? {}, ...apart),
    without(mine, ...apart),
    without(other, ...apart),
  );
  const layout = mergeLayout(was?.layout, mine.layout, other.layout);
  const { id, name, ...rest } = fields;
  const data = {
    ...(id !== undefined && { id }),
    ...(name !== undefined && { name }),
    ...mergePlace(was, mine, other),
    ...rest,
    ...(layout !== undefined && { layout }),
  };
  if (repeatsAnId(data) && !repeatsAnId(mine) && !repeatsAnId(other)) throw new Conflict();
  const bytes = mergeValue(base?.bytes, ours.bytes, theirs.bytes) as Uint8Array | undefined;
  return { ...ours, data, ...(bytes && { bytes }) };
}

const sameEntry = (a: Entry, b: Entry, ...ignored: string[]) =>
  same(without(a.data, ...ignored), without(b.data, ...ignored)) && same(a.bytes, b.bytes);

const labelOf = (path: string) => {
  const { name, place, kind } = fileLabel(path);
  return kind === "node" ? `${name} in ${place}` : name;
};

/** Whole files: for what isn't the project's, like a README. */
export const mergePaths: MergeTrees = (base, ours, theirs) => {
  const files: TreeFiles = {};
  const conflicts: string[] = [];
  for (const path of new Set([...Object.keys(ours), ...Object.keys(theirs)])) {
    const [was, mine, other] = [base[path], ours[path], theirs[path]];
    const left = same(mine, other) || same(was, other) ? mine : other;
    if (left !== mine && !same(was, mine)) {
      const lines =
        typeof was === "string" && typeof mine === "string" && typeof other === "string"
          ? mergeLines(was, mine, other)
          : undefined;
      if (lines === undefined) conflicts.push(path);
      else files[path] = lines;
    } else if (left !== undefined) files[path] = left;
  }
  return { files, conflicts };
};

/** The lines of `b` that match lines of `a`, by `a`'s line numbers. */
function matchLines(a: string[], b: string[]): Map<number, number> {
  const matches = new Map<number, number>();
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) matches.set(start, start++);
  let [endA, endB] = [a.length, b.length];
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) matches.set(--endA, --endB);
  const [rows, columns] = [endA - start, endB - start];
  if (rows * columns > 4_000_000) return matches;
  const longest = Array.from({ length: rows + 1 }, () => new Uint32Array(columns + 1));
  for (let i = rows - 1; i >= 0; i--)
    for (let j = columns - 1; j >= 0; j--)
      longest[i]![j] =
        a[start + i] === b[start + j]
          ? longest[i + 1]![j + 1]! + 1
          : Math.max(longest[i + 1]![j]!, longest[i]![j + 1]!);
  for (let i = 0, j = 0; i < rows && j < columns;)
    if (a[start + i] === b[start + j]) matches.set(start + i++, start + j++);
    else if (longest[i + 1]![j]! >= longest[i]![j + 1]!) i++;
    else j++;
  return matches;
}

/** Git's three-way line merge, or nothing when both sides changed the same lines. */
export function mergeLines(base: string, ours: string, theirs: string): string | undefined {
  const [was, mine, other] = [base, ours, theirs].map((t) => t.split("\n")) as [
    string[],
    string[],
    string[],
  ];
  const [toMine, toOther] = [matchLines(was, mine), matchLines(was, other)];
  const out: string[] = [];
  let [at, a, z] = [0, 0, 0];
  for (let i = 0; i <= was.length; i++) {
    const end = i === was.length;
    const [nextA, nextZ] = end ? [mine.length, other.length] : [toMine.get(i), toOther.get(i)];
    if (nextA === undefined || nextZ === undefined) continue;
    const before = was.slice(at, i);
    const [partA, partZ] = [mine.slice(a, nextA), other.slice(z, nextZ)];
    if (same(partA, partZ) || same(before, partZ)) out.push(...partA);
    else if (same(before, partA)) out.push(...partZ);
    else return undefined;
    if (end) break;
    out.push(was[i]!);
    [at, a, z] = [i + 1, nextA + 1, nextZ + 1];
  }
  return out.join("\n");
}

/** Names that have to be one of a kind, after two branches picked the same one. */
export function withUniqueNames(project: Project): Project {
  let out = project;
  const again = <T extends { id: string; name: string }>(items: T[] | undefined) => {
    const seen = new Set<string>();
    return (items ?? []).filter((item) => {
      if (!seen.has(item.name)) return void seen.add(item.name);
      return true;
    });
  };
  const renamed = <T extends { id: string }>(items: T[] | undefined, id: string, name: string) =>
    items!.map((item) => (item.id === id ? { ...item, name } : item));
  for (const { id, name } of again(project.scenes))
    out = { ...out, scenes: renamed(out.scenes, id, uniqueSceneName(out, name)) };
  for (const { id, name } of again(project.files))
    out = { ...out, files: renamed(out.files, id, freshScriptName(out, name)) };
  for (const { id, name } of again(project.styles))
    out = { ...out, styles: renamed(out.styles, id, freshStyleName(out, name)) };
  for (const { id, name } of again(project.assets))
    out = {
      ...out,
      assets: renamed(
        out.assets,
        id,
        freeAssetName(
          out.assets!.map((a) => a.name),
          name,
        ),
      ),
    };
  return withoutTwinFolders(out);
}

/** Both branches made a folder with one name: it's one folder. */
function withoutTwinFolders(project: Project): Project {
  const folders = project.folders ?? [];
  for (const [i, folder] of folders.entries()) {
    const twin = folders.findIndex((f) => f.name === folder.name && f.parent === folder.parent);
    if (twin === i) continue;
    const [gone, kept] = [folder.id, folders[twin]!.id];
    const move = <T extends { folder?: string }>(items: T[]) =>
      items.map((item) => (item.folder === gone ? { ...item, folder: kept } : item));
    return withoutTwinFolders({
      ...project,
      folders: folders
        .filter((f) => f.id !== gone)
        .map((f) => (f.parent === gone ? { ...f, parent: kept } : f)),
      scenes: move(project.scenes),
      ...(project.files && { files: move(project.files) }),
      ...(project.styles && { styles: move(project.styles) }),
      ...(project.assets && { assets: move(project.assets) }),
    });
  }
  return project;
}

/**
 * Merges by what the files are, not where: a node that one branch renamed or moved and another
 * edited is still one node, and two things with one name are two things.
 */
export const mergeProjects: MergeTrees = (base, ours, theirs) => {
  const split = (files: TreeFiles) => {
    const entries = readEntries(files);
    return {
      entries: new Map(entries.map((e) => [e.key, e])),
      rest: Object.fromEntries(Object.entries(files).filter(([path]) => !isProjectFile(path))),
    };
  };
  const [was, mine, other] = [split(base), split(ours), split(theirs)];
  const rest = mergePaths(was.rest, mine.rest, other.rest);
  const conflicts = [...rest.conflicts];
  const merged = new Map<string, Entry>();
  const removed = new Map<string, Entry>();
  for (const key of new Set([...mine.entries.keys(), ...other.entries.keys()])) {
    const [b, o, t] = [was.entries.get(key), mine.entries.get(key), other.entries.get(key)];
    if (o && t) {
      try {
        merged.set(key, b && sameEntry(b, o) ? t : mergeEntry(b, o, t));
      } catch (error) {
        if (!(error instanceof Conflict)) throw error;
        conflicts.push(labelOf(o.path));
      }
      continue;
    }
    const left = (o ?? t)!;
    if (!b) merged.set(key, left);
    // Only sorted differently: it can still be deleted.
    else if (sameEntry(b, left, "order")) removed.set(key, left);
    else conflicts.push(labelOf(left.path));
  }
  for (const entry of merged.values()) {
    const scene = entry.kind === "node" && removed.get(`scene:${entry.scope}`);
    if (scene) conflicts.push(labelOf(scene.path));
  }
  if (conflicts.length) return { files: {}, conflicts: [...new Set(conflicts)] };
  if (!merged.size) return { files: rest.files, conflicts };

  const entries = [...merged.values()];
  const read: { project: Project; assets: AssetFiles } = entriesToProject(entries);
  const project = withUniqueNames(read.project);
  return {
    files: { ...rest.files, ...projectToFiles(project, read.assets, indexEntries(entries)) },
    conflicts,
  };
};

import type { GitChange } from "./repo.ts";
import { ASSET_SUFFIX, fileLabel, type FileLabel, type TreeIndex } from "./tree.ts";

/** The changes with each added file that was renamed or moved told where it was. */
export function withMoves(changes: GitChange[], before: TreeIndex, after: TreeIndex): GitChange[] {
  const byPath = new Map(changes.map((c) => [c.path, c]));
  const moved = new Map<string, Pick<GitChange, "from" | "same">>();
  for (const [key, now] of after) {
    const was = before.get(key);
    if (!was || was.path === now.path) continue;
    if (byPath.get(now.path)?.kind !== "added" || byPath.get(was.path)?.kind !== "deleted")
      continue;
    moved.set(now.path, { from: was.path, ...(was.text === now.text && { same: true }) });
    if (!key.startsWith("asset:")) continue;
    const [to, from] = [now.path, was.path].map((p) => p.slice(0, -ASSET_SUFFIX.length));
    if (byPath.get(to!)?.kind === "added" && byPath.get(from!)?.kind === "deleted")
      moved.set(to!, { from: from! });
  }
  return changes.map((c) => (moved.has(c.path) ? { ...c, ...moved.get(c.path) } : c));
}

/** One line in Source Control: one thing that changed, though it can be several files. */
export interface ChangeRow {
  path: string;
  /** Every file it stands for, to stage or discard together. */
  paths: string[];
  kind: GitChange["kind"] | "renamed";
  from?: string;
  label: FileLabel;
  /** Under its scene's row. */
  inside: boolean;
  /** How many nodes came or went with a scene. */
  nodes?: number;
}

export interface ChangeGroup {
  /** A scene with changed nodes; its own row, when it changed too, is first. */
  scene?: string;
  rows: ChangeRow[];
}

const dirOf = (path: string) => path.slice(0, path.lastIndexOf("/"));
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** The changed files as rows: each scene with its nodes, then everything else. */
export function changeGroups(changes: GitChange[]): ChangeGroup[] {
  const byPath = new Map(changes.map((c) => [c.path, c]));
  const gone = new Set<string>();
  const rows = new Map<string, ChangeRow>();
  for (const change of changes) {
    const { path, from } = change;
    const renamed = from !== undefined && byPath.has(from);
    if (renamed) gone.add(from);
    rows.set(path, {
      path,
      paths: renamed ? [path, from] : [path],
      kind: renamed ? "renamed" : change.kind,
      ...(renamed && { from }),
      label: fileLabel(path),
      inside: false,
    });
  }
  for (const path of gone) rows.delete(path);

  const heirs = new Map<ChangeRow, ChangeRow>();
  const into = (row: ChangeRow, part: ChangeRow) => {
    let to = row;
    while (heirs.has(to)) to = heirs.get(to)!;
    to.paths.push(...part.paths);
    heirs.set(part, to);
    rows.delete(part.path);
  };
  // An asset's own file and what's known about it are one thing.
  for (const row of rows.values()) {
    const bytes = row.label.kind === "asset" && rows.get(row.path.slice(0, -ASSET_SUFFIX.length));
    if (bytes) into(bytes, row);
  }

  // Files that only moved along with their scene or folder, however deep.
  const holders = new Map<string, ChangeRow>();
  for (const row of rows.values())
    if (row.from !== undefined && (row.label.kind === "scene" || row.label.kind === "folder"))
      holders.set(`${dirOf(row.from)}\n${dirOf(row.path)}`, row);
  for (const row of rows.values()) {
    if (row.from === undefined || !byPath.get(row.path)?.same) continue;
    let [from, to] = [row.from, row.path];
    if (row.label.kind === "folder") [from, to] = [dirOf(from), dirOf(to)];
    while (nameOf(from) === nameOf(to) && from.includes("/")) {
      [from, to] = [dirOf(from), dirOf(to)];
      const holder = holders.get(`${from}\n${to}`);
      if (!holder || holder === row) continue;
      into(holder, row);
      break;
    }
  }

  const scenes = new Map<string, ChangeGroup>();
  const others: ChangeRow[] = [];
  const groupOf = (scene: string) => {
    const group = scenes.get(scene) ?? { scene, rows: [] };
    scenes.set(scene, group);
    return group;
  };
  for (const row of rows.values())
    if (row.label.kind === "scene") groupOf(row.label.name).rows.push(row);
  for (const row of rows.values()) {
    if (row.label.kind === "scene") continue;
    if (row.label.kind !== "node") {
      others.push(row);
      continue;
    }
    const group = groupOf(row.label.place);
    const scene = group.rows[0];
    // A new or deleted scene is one change, not one for each node.
    if (scene?.label.kind === "scene" && scene.kind !== "modified" && scene.kind === row.kind) {
      scene.paths.push(...row.paths);
      scene.nodes = (scene.nodes ?? 0) + 1;
    } else group.rows.push({ ...row, inside: true });
  }
  return [...scenes.values(), ...(others.length ? [{ rows: others }] : [])];
}

/** How many things changed, however many files that took. */
export const rowCount = (changes: GitChange[]) =>
  changeGroups(changes).reduce((sum, group) => sum + group.rows.length, 0);

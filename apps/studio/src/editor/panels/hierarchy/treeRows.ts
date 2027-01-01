import type { SceneNode } from "../../../project/model.ts";
import type { MadeRow } from "../../../project/runningIn.ts";
import { sceneRows, type SceneRow } from "../../../project/session.ts";

export const TREE_ROW =
  "group relative flex cursor-default select-none items-center gap-1 pr-2 text-[12px] outline-none focus-visible:outline-solid focus-visible:outline-1 focus-visible:-outline-offset-1";

type Made = ReadonlyMap<string, readonly MadeRow[]>;

/**
 * A row of the scene tree: a node, a clone of one, what the running project made ("made"), or a
 * clone inside a placed scene, which the tree doesn't list the insides of ("inner").
 */
export interface TreeRow {
  kind: "node" | "clone" | "made" | "inner";
  key: string;
  label: string;
  depth: number;
  node: SceneNode;
  open?: boolean;
  skip?: boolean;
  /** The first row of a clone. */
  top?: boolean;
}

/**
 * Every row that shows, in order. What the project made in a node comes after its other children. A
 * waiting question is over everything, so it comes first.
 */
export function treeRows(
  root: SceneNode,
  clones: Parameters<typeof sceneRows>[1],
  made: Made,
  collapsed: ReadonlySet<string>,
  openMade: ReadonlySet<string>,
  showClones = true,
  asked: SceneNode | null = null,
): TreeRow[] {
  if (!showClones) return treeRows(root, [], new Map(), collapsed, openMade, true, asked);
  const rows: TreeRow[] = [];
  const addMade = (node: SceneNode, depth: number) => {
    const open = node.children.length ? openMade.has(node.id) : undefined;
    rows.push({ kind: "made", key: node.id, label: node.name, depth, node, open });
    if (open) for (const child of node.children) addMade(child, depth + 1);
  };
  // The nodes above the last row, whose children may have ended.
  const above: SceneRow[] = [];
  const endAt = (depth: number) => {
    while (above.length && above.at(-1)!.depth >= depth) {
      const { node, depth: own } = above.pop()!;
      if (collapsed.has(node.id)) continue;
      for (const { key, node: child, clone } of made.get(node.id) ?? []) {
        const at = { key, label: child.name, depth: own + 1, node: child };
        if (clone) rows.push({ kind: "inner", ...at, skip: true });
        else addMade(child, own + 1);
      }
    }
  };
  for (const row of sceneRows(root, clones, collapsed)) {
    const { node, depth, liveId, cloned } = row;
    endAt(depth);
    const at = { label: node.name, depth, node };
    if (cloned) {
      const open = node.children.length ? !collapsed.has(liveId) : undefined;
      rows.push({ kind: "clone", key: liveId, ...at, open, skip: true, top: !!row.clone });
      continue;
    }
    above.push(row);
    const question = node.id === root.id ? asked : null;
    const open =
      node.children.length || made.has(node.id) || question ? !collapsed.has(node.id) : undefined;
    rows.push({ kind: "node", key: node.id, ...at, open });
    if (question && open) addMade(question, depth + 1);
  }
  endAt(0);
  return rows;
}

/** How many clones and spawned copies the tree leaves out when it doesn't show them. */
export function hiddenClones(clones: Parameters<typeof sceneRows>[1], made: Made) {
  const rows = [...made.values()].flat();
  const top = clones.filter((c) => !c.within).map((c) => c.key);
  const all = new Set([...top, ...rows.filter((r) => r.clone).map((r) => r.key)]);
  const spawned = rows.filter((r) => !r.clone).length;
  return { clones: all.size, spawned, total: all.size + spawned };
}

/** Whether a running project still has the same nodes, so the tree doesn't render on every step. */
export function sameMade(a: Made, b: Made) {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const [holder, rows] of a) {
    const others = b.get(holder);
    if (others?.length !== rows.length) return false;
    if (rows.some((r, i) => r.key !== others[i]!.key || r.node !== others[i]!.node)) return false;
  }
  return true;
}

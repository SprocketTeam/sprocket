import type { Shape, ShapeGroup } from "./vector.ts";

// Groups in the vector editor. Shapes stay one flat list in paint order, each naming the group it's
// in, and groups name the group around them. Changes to that go through the tree below, which keeps
// each group's shapes side by side and drops empty groups.

export interface Grouped {
  shapes: Shape[];
  groups?: ShapeGroup[];
}

export type VectorNode = { shape: Shape } | { group: ShapeGroup; children: VectorNode[] };

const idOf = (node: VectorNode) => ("shape" in node ? node.shape.id : node.group.id);

/** The groups around a shape or group, outermost first. */
export function groupPath(doc: Grouped, id: string): string[] {
  const groups = new Map(doc.groups?.map((g) => [g.id, g]));
  const path: string[] = [];
  const own = groups.get(id);
  let at = own ? own.parent : doc.shapes.find((s) => s.id === id)?.group;
  while (at && groups.has(at) && !path.includes(at) && at !== id) {
    path.unshift(at);
    at = groups.get(at)!.parent;
  }
  return path;
}

export function treeOf(doc: Grouped): VectorNode[] {
  const groups = new Map(doc.groups?.map((g) => [g.id, g]));
  const roots: VectorNode[] = [];
  const lists = new Map<string, VectorNode[]>();
  const listOf = (id: string | undefined, seen: string[]): VectorNode[] => {
    const group = id === undefined || seen.includes(id) ? undefined : groups.get(id);
    if (!group) return roots;
    const known = lists.get(group.id);
    if (known) return known;
    const children: VectorNode[] = [];
    listOf(group.parent, [...seen, group.id]).push({ group, children });
    lists.set(group.id, children);
    return children;
  };
  for (const shape of doc.shapes) listOf(shape.group, []).push({ shape });
  return roots;
}

/** The document with its shapes and groups as the tree has them. */
export function withTree<D extends Grouped>(doc: D, tree: VectorNode[]): D {
  const shapes: Shape[] = [];
  const groups: ShapeGroup[] = [];
  const visit = (nodes: VectorNode[], parent?: string) => {
    for (const node of nodes) {
      if ("shape" in node) {
        const { group: _, ...shape } = node.shape;
        shapes.push(parent ? { ...shape, group: parent } : shape);
      } else if (leavesOf(node).length) {
        const { parent: _, ...group } = node.group;
        groups.push(parent ? { ...group, parent } : group);
        visit(node.children, group.id);
      }
    }
  };
  visit(tree);
  const { groups: _, ...rest } = doc;
  return { ...rest, shapes, ...(groups.length && { groups }) } as D;
}

const leavesOf = (node: VectorNode): Shape[] =>
  "shape" in node ? [node.shape] : node.children.flatMap(leavesOf);

/** Every shape in a group, or the shape itself. */
export function shapesIn(doc: Grouped, id: string): string[] {
  if (!doc.groups?.some((g) => g.id === id)) return [id];
  return doc.shapes.filter((s) => groupPath(doc, s.id).includes(id)).map((s) => s.id);
}

/** The largest nodes whose shapes are all picked, in paint order. */
export function pickedNodes(tree: VectorNode[], picked: string[]): VectorNode[] {
  const ids = new Set(picked);
  const visit = (node: VectorNode): VectorNode[] =>
    leavesOf(node).every((s) => ids.has(s.id))
      ? [node]
      : "shape" in node
        ? []
        : node.children.flatMap(visit);
  return tree.flatMap(visit);
}

/**
 * What a click on a shape picks: the outermost group around it, or, inside the opened group `within`,
 * the next one in. Clicking outside `within` steps out to the nearest group that holds both.
 */
export function unitAt(
  doc: Grouped,
  shapeId: string,
  within: string | null,
): { id: string; within: string | null } {
  const path = groupPath(doc, shapeId);
  const open = within ? [...groupPath(doc, within), within] : [];
  let depth = 0;
  while (depth < open.length && open[depth] === path[depth]) depth++;
  return { id: path[depth] ?? shapeId, within: open[depth - 1] ?? null };
}

/** Shapes that don't show, because they or a group around them are hidden. */
export function hiddenShapes(doc: Grouped): Set<string> {
  const out = new Set<string>();
  const visit = (node: VectorNode, hidden: boolean) => {
    if ("shape" in node) {
      if (hidden || node.shape.hidden) out.add(node.shape.id);
    } else for (const child of node.children) visit(child, hidden || !!node.group.hidden);
  };
  for (const node of treeOf(doc)) visit(node, false);
  return out;
}

function without(nodes: VectorNode[], ids: Set<string>): VectorNode[] {
  return nodes.flatMap((node): VectorNode[] => {
    if (ids.has(idOf(node))) return [];
    return ["shape" in node ? node : { ...node, children: without(node.children, ids) }];
  });
}

/** The picked shapes and groups in one new group, where the frontmost of them was. */
export function grouped<D extends Grouped>(doc: D, picked: string[], id: string): D {
  const tree = treeOf(doc);
  const units = pickedNodes(tree, picked);
  if (units.length < 2) return doc;
  const ids = new Set(units.map(idOf));
  const paths = units.map((u) => groupPath(doc, idOf(u)));
  let depth = 0;
  while (paths[0]![depth] && paths.every((p) => p[depth] === paths[0]![depth])) depth++;
  const scope = paths[0]![depth - 1];
  const front = idOf(units.at(-1)!);
  const made: VectorNode = { group: { id }, children: units };
  const place = (nodes: VectorNode[]): VectorNode[] =>
    nodes.flatMap((node) => {
      const kept = without([node], ids);
      const holdsFront =
        idOf(node) === front || ("group" in node && groupPath(doc, front).includes(node.group.id));
      return holdsFront ? [...kept, made] : kept;
    });
  const visit = (nodes: VectorNode[]): VectorNode[] =>
    nodes.map((node) => {
      if ("shape" in node) return node;
      return {
        ...node,
        children: node.group.id === scope ? place(node.children) : visit(node.children),
      };
    });
  return withTree(doc, scope ? visit(tree) : place(tree));
}

/** Takes the picked groups apart, one level. What a hidden group held stays hidden. */
export function ungrouped<D extends Grouped>(doc: D, picked: string[]): D {
  const tree = treeOf(doc);
  const ids = new Set(pickedNodes(tree, picked).map(idOf));
  const visit = (nodes: VectorNode[]): VectorNode[] =>
    nodes.flatMap((node): VectorNode[] => {
      if ("shape" in node) return [node];
      if (!ids.has(node.group.id)) return [{ ...node, children: visit(node.children) }];
      if (!node.group.hidden) return node.children;
      return node.children.map((child) =>
        "shape" in child
          ? { shape: { ...child.shape, hidden: true } }
          : { ...child, group: { ...child.group, hidden: true } },
      );
    });
  return withTree(doc, visit(tree));
}

export interface DropPlace {
  /** The shape or group dropped beside, or the group dropped into. */
  id: string;
  /** In paint order: `above` is in front of it. `into` is the front of the group. */
  where: "above" | "below" | "into";
}

/** Moves shapes and groups beside another, or to the back when `to` is null. */
export function movedTo<D extends Grouped>(doc: D, moving: string[], to: DropPlace | null): D {
  const tree = treeOf(doc);
  const ids = new Set(moving);
  // A group can't go inside itself.
  if (to && [...groupPath(doc, to.id), to.id].some((id) => ids.has(id))) return doc;
  const taken: VectorNode[] = [];
  const collect = (nodes: VectorNode[]) => {
    for (const node of nodes) {
      if (ids.has(idOf(node))) taken.push(node);
      else if ("group" in node) collect(node.children);
    }
  };
  collect(tree);
  const rest = without(tree, ids);
  if (!to) return withTree(doc, [...taken, ...rest]);
  const visit = (nodes: VectorNode[]): VectorNode[] =>
    nodes.flatMap((node): VectorNode[] => {
      const here = idOf(node) === to.id;
      if (here && to.where === "above") return [node, ...taken];
      if (here && to.where === "below") return [...taken, node];
      if ("shape" in node) return [node];
      return [{ ...node, children: here ? [...node.children, ...taken] : visit(node.children) }];
    });
  return withTree(doc, visit(rest));
}

/** Moves what's picked one step, or all the way, forward or back among what's beside it. */
export function arranged<D extends Grouped>(doc: D, picked: string[], by: 1 | -1, far: boolean): D {
  const tree = treeOf(doc);
  const ids = new Set(pickedNodes(tree, picked).map(idOf));
  const visit = (nodes: VectorNode[]): VectorNode[] => {
    const list = nodes.map((node) =>
      "shape" in node || ids.has(node.group.id)
        ? node
        : { ...node, children: visit(node.children) },
    );
    const mine = (node: VectorNode) => ids.has(idOf(node));
    if (far) {
      const moving = list.filter(mine);
      const rest = list.filter((node) => !mine(node));
      return by > 0 ? [...rest, ...moving] : [...moving, ...rest];
    }
    const order = by > 0 ? [...list.keys()].reverse() : [...list.keys()];
    for (const i of order) {
      const next = list[i + by];
      if (!mine(list[i]!) || !next || mine(next)) continue;
      [list[i], list[i + by]] = [next, list[i]!];
    }
    return list;
  };
  return withTree(doc, visit(tree));
}

/** The picked shapes with the groups that were picked whole, to copy. */
export function pieceOf(doc: Grouped, picked: string[]): Grouped {
  return withTree({ shapes: [] }, pickedNodes(treeOf(doc), picked));
}

/** Adds a copied piece with new ids at the front: of the group `scope`, or of the picture. */
export function pasted<D extends Grouped>(
  doc: D,
  piece: Grouped,
  makeId: () => string,
  change: (s: Shape) => Shape,
  scope?: string,
): { doc: D; picked: string[] } {
  const picked: string[] = [];
  const copy = (node: VectorNode): VectorNode => {
    const id = makeId();
    if ("group" in node) return { group: { ...node.group, id }, children: node.children.map(copy) };
    picked.push(id);
    return { shape: { ...change(node.shape), id } };
  };
  const copies = treeOf(piece).map(copy);
  const visit = (nodes: VectorNode[]): VectorNode[] =>
    nodes.map((node) => {
      if ("shape" in node) return node;
      return {
        ...node,
        children: node.group.id === scope ? [...node.children, ...copies] : visit(node.children),
      };
    });
  const tree = treeOf(doc);
  const known = scope && doc.groups?.some((g) => g.id === scope);
  return { doc: withTree(doc, known ? visit(tree) : [...tree, ...copies]), picked };
}

/** The group every picked shape and group sits directly in, if they share one. */
export function sharedParent(doc: Grouped, picked: string[]): string | undefined {
  const parents = pickedNodes(treeOf(doc), picked).map((n) => groupPath(doc, idOf(n)).at(-1));
  return parents.length && parents.every((p) => p === parents[0]) ? parents[0] : undefined;
}

import { useMemo } from "react";
import { isA, type SceneNode } from "../../project/model.ts";
import { drawPasses, projectLayers, type DrawNode } from "../../project/layers.ts";
import { placedChildren, type CloneView, type LiveProps } from "../../project/session.ts";
import { useStudio } from "../../project/store.ts";
import { seenBy } from "../../project/editState.ts";
import { defaultsOf } from "../../project/style.ts";

export interface Shown {
  key: string;
  node: SceneNode;
  group: string;
  ids?: Record<string, string>;
}

/** What one pass over the tree draws: bodies in `draw`, and the nodes it walks to reach them. */
export interface StagePass {
  key: string;
  draw: ReadonlySet<string>;
  walk: ReadonlySet<string>;
  /** Draws the selected node's handles, over everything else. */
  gizmo?: boolean;
}

const shownRoots = new WeakMap<SceneNode, Shown[]>();
const NONE: Shown[] = [];

/** The one root a stage draws, the same list each time, so memoized passes skip redrawing. */
export function rootShown(root: SceneNode | null): Shown[] {
  if (!root) return NONE;
  let shown = shownRoots.get(root);
  if (!shown) shownRoots.set(root, (shown = [{ key: root.id, node: root, group: "" }]));
  return shown;
}

const liveIdOf = (s: Shown) => s.ids?.[s.node.id] ?? s.node.id;

/** The 2D nodes and the controls inside them; controls at the top are on the screen, drawn apart. */
export function drawTree(
  shown: Shown,
  live: LiveProps | null,
  clones: readonly CloneView[],
  inside2d: boolean,
): DrawNode | null {
  const { node } = shown;
  const id = liveIdOf(shown);
  if (isA(node.type, "Control")) return inside2d ? { id, body: true, children: [] } : null;
  const is2d = isA(node.type, "Node2D");
  const own = live?.[id] ?? node.props;
  const prop = (name: string) => own[name] ?? defaultsOf(node.type)[name];
  const children = placedChildren(node, shown.group, shown.ids, clones)
    .map((c) => drawTree(c, live, clones, inside2d || is2d))
    .filter((c) => c !== null);
  return {
    id,
    body: is2d && node.type !== "Group2D",
    ...(is2d && { layer: String(prop("layer") ?? ""), order: Number(prop("order")) || 0 }),
    children,
  };
}

function pathTo(tree: DrawNode, id: string): string[] | null {
  if (tree.id === id) return [id];
  for (const child of tree.children) {
    const below = pathTo(child, id);
    if (below) return [tree.id, ...below];
  }
  return null;
}

/** The stage's world passes, bottom first, and the pass that draws the selected node's handles. */
export function useDrawPlan(shown: readonly Shown[], selectedId?: string) {
  const key = useStudio((state) => {
    const s = seenBy(state, selectedId !== undefined);
    const trees = shown.map((r) => drawTree(r, s.live, s.clones, false)).filter((t) => t !== null);
    const passes = drawPasses(trees, projectLayers(s.project.settings)).map((p) => [
      `${p.layer}:${p.order}`,
      p.draw,
      p.walk,
    ]);
    const gizmo = selectedId
      ? (trees.map((t) => pathTo(t, selectedId)).find((p) => p !== null) ?? null)
      : null;
    return JSON.stringify([passes, gizmo]);
  });
  return useMemo(() => {
    const [passes, gizmo] = JSON.parse(key) as [[string, string[], string[]][], string[] | null];
    const world: StagePass[] = passes.map(([k, draw, walk]) => ({
      key: k,
      draw: new Set(draw),
      walk: new Set(walk),
    }));
    const handles: StagePass | null = gizmo
      ? { key: "gizmo", draw: new Set(), walk: new Set(gizmo), gizmo: true }
      : null;
    return { world, handles };
  }, [key]);
}

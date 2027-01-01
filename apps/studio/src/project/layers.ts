import type { Project, PropValue, SceneNode } from "./model.ts";

/** Draw layers (ADR 0026): named, ordered, bottom first. */
export const DEFAULT_LAYER = "Default";
export const DEFAULT_LAYERS = ["Background", DEFAULT_LAYER, "Foreground"];

/** The layers colliders can be on and hit; their order doesn't matter. */
export const DEFAULT_COLLISION_LAYERS = [DEFAULT_LAYER, "Player", "Enemies", "Walls"];

const layerNames = (own: PropValue | undefined, otherwise: readonly string[]) => [
  ...new Set((Array.isArray(own) ? own : otherwise).map((l) => String(l).trim()).filter(Boolean)),
];

/** The project's layers, bottom first, without blanks or repeats. */
export const projectLayers = (settings: Record<string, PropValue> | undefined): string[] =>
  layerNames(settings?.layers, DEFAULT_LAYERS);

/** The project's collision layers, without blanks or repeats. */
export const collisionLayers = (settings: Record<string, PropValue> | undefined): string[] =>
  layerNames(settings?.collisionLayers, DEFAULT_COLLISION_LAYERS);

/** The layers a node can pick, Default first. */
export const layerChoices = (layers: readonly string[]) =>
  layers.includes(DEFAULT_LAYER)
    ? [DEFAULT_LAYER, ...layers.filter((l) => l !== DEFAULT_LAYER)]
    : [...layers];

// A layer that's gone draws on Default, or under everything once Default is gone too.
function rankOf(layers: readonly string[], name: string) {
  const at = layers.indexOf(name);
  return at >= 0 ? at : layers.indexOf(DEFAULT_LAYER);
}

/** The one layer renamed between two lists, as [from, to]. A `to` already in `before` is a merge. */
export function renamedLayer(
  before: readonly string[],
  after: readonly string[],
): [string, string] | undefined {
  if (before.length !== after.length) return undefined;
  const changed = before.flatMap((name, i) => (name !== after[i] ? [i] : []));
  if (changed.length !== 1) return undefined;
  const from = before[changed[0]!]!.trim();
  const to = after[changed[0]!]!.trim();
  if (!from || !to || from === to) return undefined;
  return [from, to];
}

/** The list a rename leaves: renaming onto a layer that's already there drops the renamed one. */
export function layersAfterRename(before: readonly string[], after: readonly string[]): string[] {
  const renamed = renamedLayer(before, after);
  if (!renamed || !before.includes(renamed[1])) return [...after];
  return after.filter((_, i) => before[i] !== renamed[0]);
}

function changeProps(
  project: Project,
  change: (props: SceneNode["props"]) => SceneNode["props"],
): Project {
  const visit = (node: SceneNode): SceneNode => {
    const children = node.children.map(visit);
    const props = change(node.props);
    if (props === node.props && children.every((c, i) => c === node.children[i])) return node;
    return { ...node, props, children };
  };
  return {
    ...project,
    scenes: project.scenes.map((s) => {
      const root = s.root && visit(s.root);
      return root === s.root ? s : { ...s, root };
    }),
  };
}

/** Every node on `from` moves to `to`, in every scene and template. */
export const renameLayer = (project: Project, from: string, to: string): Project =>
  changeProps(project, (props) => (props.layer === from ? { ...props, layer: to } : props));

/** Every collider on `from` moves to `to`, and those that hit `from` hit `to`. */
export const renameCollisionLayer = (project: Project, from: string, to: string): Project =>
  changeProps(project, (props) => {
    const hits = props["collider.hits"];
    const listed = Array.isArray(hits) && hits.some((l) => l === from);
    if (props["collider.layer"] !== from && !listed) return props;
    return {
      ...props,
      ...(props["collider.layer"] === from && { "collider.layer": to }),
      ...(listed && {
        "collider.hits": [...new Set(hits.map((l) => (l === from ? to : l)))] as string[],
      }),
    };
  });

export interface DrawNode {
  /** Unique across the drawn tree (a live id). */
  id: string;
  /** Its own layer; empty means its parent's. */
  layer?: string;
  /** Within a layer, higher draws on top. Children add theirs to it until they pick their own layer. */
  order?: number;
  /** Draws something itself, not only its children. */
  body: boolean;
  children: DrawNode[];
}

export interface DrawPass {
  layer: string;
  order: number;
  /** Nodes whose bodies draw in this pass, bottom first. */
  draw: string[];
  /** Those nodes and everything above them, which the pass walks for their transforms. */
  walk: string[];
}

/**
 * One pass per layer and order in use, bottom first: layer, then order, then the Scene tree read
 * like a layers panel. A sibling higher in the tree draws on top, a subtree stays together, and a
 * node draws under the nodes inside it.
 */
export function drawPasses(roots: readonly DrawNode[], layers: readonly string[]): DrawPass[] {
  const passes = new Map<string, DrawPass & { rank: number; walked: Set<string> }>();
  const visit = (node: DrawNode, layer: string, order: number, above: string[]) => {
    const own = node.layer?.trim();
    const here = own || layer;
    const at = (own ? 0 : order) + (Number(node.order) || 0);
    if (node.body) {
      const rank = rankOf(layers, here);
      const key = `${rank}:${at}`;
      let pass = passes.get(key);
      if (!pass) {
        const name = layers[rank] ?? DEFAULT_LAYER;
        pass = { layer: name, order: at, draw: [], walk: [], rank, walked: new Set() };
        passes.set(key, pass);
      }
      pass.draw.push(node.id);
      for (const id of [...above, node.id]) pass.walked.add(id);
    }
    for (const child of node.children.toReversed()) visit(child, here, at, [...above, node.id]);
  };
  for (const root of roots.toReversed()) visit(root, DEFAULT_LAYER, 0, []);
  return [...passes.values()]
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .map(({ layer, order, draw, walked }) => ({ layer, order, draw, walk: [...walked] }));
}

/** Every body in the order it draws, bottom first. */
export const drawOrder = (roots: readonly DrawNode[], layers: readonly string[]) =>
  drawPasses(roots, layers).flatMap((p) => p.draw);

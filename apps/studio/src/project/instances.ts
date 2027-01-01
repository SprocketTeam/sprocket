import {
  findNode,
  findScene,
  subscenesOf,
  type Project,
  type Scene,
  type SceneNode,
  showsSubscenes,
  styleFilesOf,
  withStyles,
} from "./model.ts";

// Scenes placed in other scenes, like Godot's instanced scenes (ADR 0024). In the project an
// instance is one node with `instance` set; when a scene runs or draws, it's expanded into a copy
// of that scene's tree. Ids inside the copy are `<instance id>/<node id>`.

const SEP = "/";

export const isInstance = (node: SceneNode) => node.instance !== undefined;

/** Ids from inside an expanded instance can't be selected or changed in the editor. */
export const isInsideInstance = (id: string) => id.includes(SEP);

/** Every scene a scene places, directly or through the scenes it places. */
function placedScenes(project: Project, scene: Scene, seen = new Set<string>()): Set<string> {
  const visit = (node: SceneNode | null) => {
    if (!node) return;
    if (node.instance && !seen.has(node.instance)) {
      seen.add(node.instance);
      const from = findScene(project, node.instance);
      if (from) visit(from.root);
    }
    node.children.forEach(visit);
  };
  visit(scene.root);
  return seen;
}

/** Whether placing `source` inside `target` would place a scene inside itself. */
export function wouldLoop(project: Project, target: Scene, source: Scene) {
  return source.id === target.id || placedScenes(project, source).has(target.id);
}

const pick = (props: SceneNode["props"], names: string[] | undefined) =>
  Object.fromEntries((names ?? []).filter((n) => n in props).map((n) => [n, props[n]!]));

/** An instance as its scene's root says now, keeping its own name, id, overrides and fields. */
export function synced(project: Project, node: SceneNode): SceneNode {
  if (!node.instance) return node;
  const root = findScene(project, node.instance)?.root;
  // Its scene was deleted: it stays as a plain node with what it last showed.
  if (!root) {
    const { instance: _, overrides: __, ...plain } = node;
    return plain;
  }
  const { modifiers: _, styles: __, ...rest } = node;
  const styles = [...new Set([...(root.styles ?? []), ...(node.styles ?? [])])];
  return {
    ...rest,
    type: root.type,
    ...(root.modifiers && { modifiers: root.modifiers }),
    ...(styles.length && { styles }),
    props: { ...root.props, ...pick(node.props, node.overrides) },
    children: [],
  };
}

/** Every instance in the project brought up to date with the scene it's from. */
export function syncInstances(project: Project): Project {
  let changed = false;
  const visit = (node: SceneNode): SceneNode => {
    if (node.instance) {
      const next = synced(project, node);
      if (JSON.stringify(next) !== JSON.stringify(node)) changed = true;
      return next;
    }
    const children = node.children.map(visit);
    return children.every((c, i) => c === node.children[i]) ? node : { ...node, children };
  };
  const scenes = project.scenes.map((s) => {
    const root = s.root && visit(s.root);
    return root === s.root ? s : { ...s, root };
  });
  return changed ? { ...project, scenes } : project;
}

const owners = new WeakMap<Project, Map<string, string[]>>();

/** The subscenes a Subscenes node shows, in order: those of the scene it's in (ADR 0028). */
export function subsceneIds(project: Project, node: SceneNode): string[] {
  let byNode = owners.get(project);
  if (!byNode) owners.set(project, (byNode = new Map()));
  const hit = byNode.get(node.id);
  if (hit) return hit;
  const owner = project.scenes.find((s) => findNode(s.root, node.id));
  const ids = owner
    ? subscenesOf(project, owner.id)
        .filter((s) => s.root)
        .map((s) => s.id)
    : [];
  byNode.set(node.id, ids);
  return ids;
}

/** Which subscene a Subscenes node starts on, from 0. */
export function startSubscene(project: Project, node: SceneNode): number {
  const count = subsceneIds(project, node).length;
  const start = Math.round(Number(node.props.start ?? 1)) || 1;
  return Math.max(0, Math.min(count - 1, start - 1));
}

/** The instance a Subscenes node shows for one subscene; `key` keeps each showing of it apart. */
export function subsceneNode(
  project: Project,
  node: SceneNode,
  index: number,
  key: string,
): SceneNode | null {
  const scene = findScene(project, subsceneIds(project, node)[index] ?? "");
  if (!scene?.root) return null;
  return {
    id: `${node.id}${SEP}${key}`,
    type: scene.root.type,
    name: scene.name,
    props: { ...scene.root.props },
    ...(scene.root.styles && { styles: scene.root.styles }),
    instance: scene.id,
    children: [],
  };
}

export interface Placed {
  /** The expanded node's own scene, for checking its scripts. */
  scene: Scene;
  /** Its id in that scene. */
  sourceId: string;
  /** The expanded instance it's inside (or is): scripts look up names there first. */
  scope: string;
  /** What that instance's root is called in its own scene, so its scripts can still use it. */
  rootName: string;
  /** The expanded instance that instance is placed in, whose scripts its root also signals. */
  outer?: string;
}

export interface Expanded {
  root: SceneNode | null;
  /** For nodes that came from another scene. */
  placed: Map<string, Placed>;
}

const cache = new WeakMap<Project, WeakMap<SceneNode, Expanded>>();

/** A placed scene's script variables: what its scene's root sets, then what the copy sets. */
const mergeFields = (root: SceneNode["fields"] = {}, own: SceneNode["fields"] = {}) =>
  Object.fromEntries(
    [...new Set([...Object.keys(root), ...Object.keys(own)])].map((id) => [
      id,
      { ...root[id], ...own[id] },
    ]),
  );

type Inside = Omit<Placed, "sourceId">;

interface Growing {
  project: Project;
  placed: Map<string, Placed>;
  spawned?: Record<string, SceneNode[]>;
}

function expand(
  to: Growing,
  node: SceneNode,
  prefix: string,
  chain: string[],
  inside?: Inside,
): SceneNode {
  const { project, placed, spawned } = to;
  const id = prefix + node.id;
  if (inside) placed.set(id, { ...inside, sourceId: node.id });
  // Copies spawned while running have whole ids already, and may hold copies of their own scene.
  const added = (spawned?.[id] ?? []).map((c) => expand(to, c, "", [], inside));
  if (node.instance) {
    const scene = findScene(project, node.instance);
    if (scene?.root && !chain.includes(scene.id)) {
      const own = { scene, scope: id, rootName: scene.root.name, outer: inside?.scope };
      placed.set(id, { ...own, sourceId: scene.root.id });
      return {
        ...synced(project, node),
        id,
        scripts: [...new Set([...(scene.root.scripts ?? []), ...(node.scripts ?? [])])],
        fields: mergeFields(scene.root.fields, node.fields),
        children: [
          ...scene.root.children.map((c) => expand(to, c, id + SEP, [...chain, scene.id], own)),
          ...added,
        ],
      };
    }
  }
  // A Subscenes node shows its start subscene until the game says otherwise.
  const own =
    showsSubscenes(node.type) && !node.children.length
      ? [subsceneNode(project, node, startSubscene(project, node), "L")].filter((c) => c !== null)
      : node.children;
  const children = [...own.map((c) => expand(to, c, prefix, chain, inside)), ...added];
  return prefix ||
    own !== node.children ||
    added.length ||
    children.some((c, i) => c !== node.children[i])
    ? { ...node, id, children }
    : node;
}

/** The scene's tree with every instance replaced by a copy of its scene's tree. */
export function expandTree(project: Project, root: SceneNode | null): Expanded {
  if (!root) return { root, placed: new Map() };
  const hit = cache.get(project)?.get(root);
  if (hit) return hit;
  const placed = new Map<string, Placed>();
  const expanded = expand({ project, placed, spawned: root.spawned }, root, "", []);
  const result = { root: styled(project, placed.size ? expanded : root), placed };
  rememberExpanded(project, root, result);
  return result;
}

/** Saves expanding a tree again that's known already, like one that grew a copy at a time. */
export function rememberExpanded(project: Project, root: SceneNode, expanded: Expanded) {
  let byRoot = cache.get(project);
  if (!byRoot) cache.set(project, (byRoot = new WeakMap()));
  byRoot.set(root, expanded);
}

/** One spawned copy as `expandTree` puts it inside the node `within`, adding its nodes to `placed`. */
export function expandCopy(
  project: Project,
  copy: SceneNode,
  within: string,
  placed: Map<string, Placed>,
): SceneNode {
  const at = placed.get(within);
  // An instance's root belongs to the instance, but copies put in it go with what's around it.
  const inside = at?.scope === within ? placed.get(at.outer ?? "") : at;
  return styled(project, expand({ project, placed }, copy, "", [], inside));
}

// Styles go under each node's own props here, so everything that draws or runs a tree sees them.
function styled(project: Project, root: SceneNode): SceneNode {
  if (!styleFilesOf(project).length) return root;
  const visit = (node: SceneNode): SceneNode => {
    const self = withStyles(project, node);
    const children = node.children.map(visit);
    return self === node && children.every((c, i) => c === node.children[i])
      ? node
      : { ...self, children };
  };
  return visit(root);
}

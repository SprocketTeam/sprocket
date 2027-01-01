import { expandTree } from "./instances.ts";
import { findScene, locateNode, type SceneNode } from "./model.ts";
import { askedId, askedView } from "./question.ts";
import type { StudioState } from "./store.ts";

// A copy `spawn` made is `<scene root>/spawn<n>`, and the nodes in it `<copy>/<node>`. They're in
// the running tree only, never in the project.
const COPY = /^[^/]+\/spawn\d+(?=\/|$)/;

/** The spawned copy an id is, or is in. */
export const copyOf = (id: string): string | null => COPY.exec(id)?.[0] ?? null;

type Running = Pick<StudioState, "project" | "playingTree" | "live" | "asked">;

const runningRoot = (s: Running) => expandTree(s.project, s.playingTree).root;

function findIn(node: SceneNode, id: string): SceneNode | null {
  if (node.id === id) return node;
  for (const child of node.children) {
    const found = findIn(child, id);
    if (found) return found;
  }
  return null;
}

/** A spawned copy, or a node in one, as it was made. */
export function spawnedNode(s: Running, id: string): SceneNode | undefined {
  const copy = copyOf(id);
  const asked = s.asked && copy === askedId(s.asked) ? s.asked : null;
  const root = asked ? askedView(s.project, asked).root : copy ? runningRoot(s) : null;
  return (root && findIn(root, id)) ?? undefined;
}

/** The same with its props as the game has them now: a new object each time. */
export function spawnedNow(s: Running, id: string): SceneNode | undefined {
  const node = spawnedNode(s, id);
  const live = s.live?.[id];
  return node && live ? { ...node, props: live } : node;
}

/** The prefab a spawned node's copy is of. */
export function copyPrefab(s: Running, id: string) {
  const copy = copyOf(id);
  const instance = copy ? spawnedNode(s, copy)?.instance : undefined;
  return instance === undefined ? undefined : findScene(s.project, instance);
}

/** A node in the project, or a copy the running game spawned. */
export const nodeInScene = (s: Running, id: string): SceneNode | undefined =>
  locateNode(s.project, id)?.node ?? spawnedNow(s, id);

type Holders = ReadonlyMap<string, readonly SceneNode[]>;
const NO_COPIES: Holders = new Map();
const held = new WeakMap<SceneNode, Holders>();

/** Every spawned copy by the node in the scene tree it's listed under. */
export function copiesByHolder(s: Running): Holders {
  const root = s.playingTree && runningRoot(s);
  if (!root) return NO_COPIES;
  const hit = held.get(root);
  if (hit) return hit;
  const map = new Map<string, SceneNode[]>();
  const visit = (node: SceneNode, holder: string) => {
    for (const child of node.children) {
      if (copyOf(child.id) === child.id) {
        const list = map.get(holder);
        if (list) list.push(child);
        else map.set(holder, [child]);
        // What's in a placed scene isn't listed, so a copy in there goes under the placed scene.
      } else visit(child, child.id.includes("/") ? holder : child.id);
    }
  };
  visit(root, root.id);
  held.set(root, map);
  return map;
}

export const holdersOf = (s: Running) => [...copiesByHolder(s).keys()];

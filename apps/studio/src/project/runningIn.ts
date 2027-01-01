import { expandTree } from "./instances.ts";
import { QUESTION_SCENE } from "./builtInScenes.ts";
import { findNode, showsSubscenes, type Scene, type SceneNode } from "./model.ts";
import { askedView } from "./question.ts";
import type { CloneView } from "./session.ts";
import { copiesByHolder, copyOf } from "./spawned.ts";
import type { StudioState } from "./store.ts";

// What the running project made in the scene that's open: the playing scene, or a subscene it
// shows. In the running tree a subscene's nodes are `<Subscenes node>/<key>/<node>`.

/** Something running that the scene tree lists under the node that holds it. */
export interface MadeRow {
  key: string;
  node: SceneNode;
  clone?: boolean;
}

type Made = ReadonlyMap<string, readonly MadeRow[]>;
const NONE: Made = new Map();
const NO_CLONES: readonly CloneView[] = [];

const runningRoot = (s: StudioState) => expandTree(s.project, s.playingTree).root;

function shownSubscene(node: SceneNode | null, sceneId: string): SceneNode | null {
  if (!node) return null;
  for (const child of node.children) {
    if (showsSubscenes(node.type) && child.instance === sceneId) return child;
    const below = shownSubscene(child, sceneId);
    if (below) return below;
  }
  return null;
}

const found = new WeakMap<SceneNode, Map<string, string | null>>();

/** What the ids of a scene's nodes start with while it runs: nothing in the playing scene. Null when it isn't showing. */
export function runningPrefix(s: StudioState, scene: Scene | undefined): string | null {
  if (!s.running || !scene) return null;
  if (s.playingScene === scene.id) return "";
  const root = scene.parent ? runningRoot(s) : null;
  if (!root) return null;
  let known = found.get(root);
  if (!known) found.set(root, (known = new Map()));
  let prefix = known.get(scene.id);
  if (prefix === undefined) {
    const shown = shownSubscene(root, scene.id);
    known.set(scene.id, (prefix = shown && `${shown.id}/`));
  }
  return prefix;
}

const strip = (clone: CloneView, prefix: string): CloneView => ({
  ...clone,
  of: clone.of.slice(prefix.length),
  ids: Object.fromEntries(
    Object.entries(clone.ids).map(([id, live]) => [id.slice(prefix.length), live]),
  ),
});

const stripped = new WeakMap<readonly CloneView[], Map<string, readonly CloneView[]>>();

/** The running clones, with the ids their nodes have in the open scene. */
export function clonesIn(s: StudioState, prefix: string | null): readonly CloneView[] {
  if (prefix === null) return NO_CLONES;
  if (!prefix) return s.clones;
  let known = stripped.get(s.clones);
  if (!known) stripped.set(s.clones, (known = new Map()));
  let list = known.get(prefix);
  if (!list) {
    list = s.clones.filter((c) => c.of.startsWith(prefix)).map((c) => strip(c, prefix));
    known.set(prefix, list);
  }
  return list;
}

let last: { root: SceneNode; clones: unknown; prefix: string; made: Made } | undefined;

/** Spawned copies, and clones of nodes inside placed scenes, by the node of the open scene that holds them. */
export function madeIn(s: StudioState, scene: Scene | undefined): Made {
  const prefix = runningPrefix(s, scene);
  const root = prefix === null ? null : runningRoot(s);
  if (!root || !scene?.root || prefix === null) return NONE;
  if (last?.root === root && last.clones === s.clones && last.prefix === prefix) return last.made;
  const made = new Map<string, MadeRow[]>();
  const add = (holder: string, row: MadeRow) => {
    const rows = made.get(holder);
    if (rows) rows.push(row);
    else made.set(holder, [row]);
  };
  const copies = prefix ? copiesUnder(root, prefix, scene.root.id) : copiesByHolder(s);
  const holderOf = new Map<string, string>();
  for (const [holder, nodes] of copies)
    for (const node of nodes) {
      holderOf.set(node.id, holder);
      add(holder, { key: node.id, node });
    }
  for (const clone of s.clones) {
    if (clone.within) continue;
    const copy = copyOf(clone.of);
    const local = clone.of.slice(prefix.length);
    // The scene tree lists a clone of the scene's own node itself.
    if (!copy && (!clone.of.startsWith(prefix) || !local.includes("/"))) continue;
    const holder = copy ? holderOf.get(copy) : local.split("/")[0];
    const node = holder && findNode(root, clone.of);
    if (holder && node) add(holder, { key: clone.key, node, clone: true });
  }
  last = { root, clones: s.clones, prefix, made };
  return made;
}

/** The dialog of a waiting question, which the scene tree lists first in the running scene's root. */
export function askedIn(s: StudioState, scene: Scene | undefined): SceneNode | null {
  if (!s.running || !s.asked || !scene?.root || scene.id === QUESTION_SCENE) return null;
  // A file runs with no scene, so whichever is open lists it.
  if (s.playingScene && runningPrefix(s, scene) === null) return null;
  return askedView(s.project, s.asked).root;
}

function copiesUnder(root: SceneNode, prefix: string, rootId: string) {
  const held = new Map<string, SceneNode[]>();
  const visit = (node: SceneNode, holder: string) => {
    for (const child of node.children) {
      if (copyOf(child.id) === child.id) held.set(holder, [...(held.get(holder) ?? []), child]);
      else {
        const local = child.id.slice(prefix.length);
        visit(child, local.includes("/") ? holder : local);
      }
    }
  };
  const top = findNode(root, prefix.slice(0, -1));
  if (top) visit(top, rootId);
  return held;
}

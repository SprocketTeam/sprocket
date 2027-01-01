import { getSetting } from "../../settings.ts";
import { createRequest } from "../../extensions/requests.ts";
import { expandTree } from "../../project/instances.ts";
import {
  findNode,
  findScene,
  mainScene,
  showsSubscenes,
  type Scene,
  type SceneNode,
} from "../../project/model.ts";
import { copyOf, copyPrefab } from "../../project/spawned.ts";
import { shownSceneId, store, type StudioState } from "../../project/store.ts";
import { showPanel } from "../shell/dock/dock.ts";
import { isMobileViewport } from "../shell/mobile.ts";
import { showSidebar } from "../sidebar/sidebar.ts";
import { frameNode } from "./frame.ts";
import { openScene } from "./prefabMode.ts";
import { combinedViews, viewMode } from "./viewMode.ts";

/** Whether the next click in the Game view picks a node instead of playing. */
export const pickingNode = createRequest(false);

/** The node picked last, for the scene tree to open the rows it's under. */
export const pickedNode = createRequest<{ id: string } | null>(null);

interface Source {
  scene: Scene;
  node: SceneNode;
}

/** The node to edit for one the game draws: in its own subscene, the prefab for a spawned copy, or
 * the placed prefab it's part of. */
export function sourceOf(s: StudioState, id: string): Source | null {
  const { project } = s;
  const playing = s.running && s.playingScene ? findScene(project, s.playingScene) : undefined;
  let scene = playing ?? mainScene(project);
  if (!scene?.root) return null;
  const { placed } = expandTree(project, (playing && s.playingTree) ?? scene.root);
  let at = "";
  const copy = copyOf(id);
  if (copy) {
    const prefab = copyPrefab(s, id);
    if (!prefab?.root) return null;
    if (id === copy) return { scene: prefab, node: prefab.root };
    scene = prefab;
    at = `${copy}/`;
  }
  for (;;) {
    const [local, key] = id.slice(at.length).split("/");
    const node = findNode(scene.root, local!);
    if (!node) return null;
    if (key === undefined || node.instance || !showsSubscenes(node.type)) return { scene, node };
    // A shown subscene adds a key: `<Subscenes node>/L3/<node>`.
    at += `${local}/${key}`;
    const inner = placed.get(at)?.scene;
    if (!inner?.root) return { scene, node };
    if (at === id) return { scene: inner, node: inner.root };
    scene = inner;
    at += "/";
  }
}

/** Selects what a click in the Game view picked, and shows it in the Scene view and scene tree. */
export function showPicked(id: string) {
  pickingNode.set(false);
  const source = sourceOf(store.state, id);
  if (!source) return;
  if (source.scene.id !== shownSceneId(store.state)) openScene(source.scene.id);
  store.select(source.node.id);
  pickedNode.set({ id: source.node.id });
  const opens = getSetting("scene.pickOpens");
  if (!isMobileViewport() && opens !== "none") {
    if (opens !== "inspector") showSidebar("explorer");
    if (opens !== "explorer") showPanel("inspector");
  }
  // In the one view the node is already where the click was.
  if (!combinedViews()) frameNode(source.node.id);
}

export function togglePickNode() {
  if (pickingNode.get()) return pickingNode.set(false);
  if (combinedViews()) viewMode.set("play");
  showPanel("preview");
  pickingNode.set(true);
}

import {
  allNodes,
  findScene,
  locateNode,
  sceneKind,
  sceneOfNode,
  subscenesOf,
  type Project,
  type Scene,
  type SceneNode,
} from "../../../project/model.ts";
import { editedScene, type StudioState } from "../../../project/store.ts";
import { defaultsOf } from "../../../project/style.ts";

/** Whose transition it is: a scene's (from Scene settings) or a Subscenes node's. */
export type TransitionOwner = { scene: string } | { node: string };

export interface Sides {
  /** Where it can change from: another scene, or any of the node's subscenes. */
  from: Scene[];
  to: Scene[];
}

export function sidesOf(project: Project, owner: TransitionOwner | undefined): Sides {
  if (!owner) return { from: [], to: [] };
  if ("node" in owner) {
    const scene = sceneOfNode(project, owner.node);
    const subs = scene ? subscenesOf(project, scene.id) : [];
    return { from: subs, to: subs };
  }
  const scene = project.scenes.find((s) => s.id === owner.scene);
  const others = project.scenes.filter(
    (s) => !s.parent && s.id !== owner.scene && s.root && sceneKind(s) === "2d",
  );
  return { from: others, to: scene ? [scene] : [] };
}

const hasTransition = (node: SceneNode) => "transition" in defaultsOf(node.type);

/** Whose transition the Transitions tab edits, following the selection like the Scene tab:
 * a selected Subscenes node, else the edited scene (a subscene's is its Subscenes node's).
 * A key, so a selector returns the same value until it changes. */
export function transitionTarget(s: StudioState): string {
  const selected =
    s.inspecting === "node" && s.selectedId ? locateNode(s.project, s.selectedId)?.node : undefined;
  if (selected && hasTransition(selected)) return `node:${selected.id}`;
  const scene = editedScene(s);
  if (!scene) return "";
  if (scene.parent) {
    const holder = allNodes(findScene(s.project, scene.parent)?.root ?? null).find(hasTransition);
    return holder ? `node:${holder.id}` : "";
  }
  return sceneKind(scene) === "2d" ? `scene:${scene.id}` : "";
}

export function ownerOf(target: string): TransitionOwner | null {
  if (target.startsWith("node:")) return { node: target.slice(5) };
  if (target.startsWith("scene:")) return { scene: target.slice(6) };
  return null;
}

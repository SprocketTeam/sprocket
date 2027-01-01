import { createRequest } from "../../extensions/requests.ts";
import { findScene, isPrefab, locateNode, mainScene } from "../../project/model.ts";
import { projectPrefabWord } from "../../project/appProject.ts";
import { shownSceneId, store } from "../../project/store.ts";
import { revealScene } from "../shell/dock/dock.ts";
import { notify } from "../shell/notifications.ts";

// Like Unity's Prefab Mode: a prefab opens in the usual editing view, and Back returns to the
// scenes it was opened from, last one first.
const trail = createRequest<string[]>([]);

export const usePrefabTrail = trail.useValue;

/** Opens a scene for editing and brings Scene View forward; a prefab remembers the scene it was opened from. */
export function openScene(id: string, inspect = false, reveal = true) {
  const { project } = store.state;
  const sceneId = shownSceneId(store.state);
  const scene = findScene(project, id);
  if (!scene) return;
  if (isPrefab(project, scene) && id !== sceneId) {
    const from = findScene(project, sceneId);
    const before = from && isPrefab(project, from) ? trail.get().filter((x) => x !== id) : [];
    trail.set(from ? [...before, from.id] : before);
  }
  store.editScene(id, inspect);
  if (reveal) revealScene();
}

/** Goes back to the scene at `index` in the trail; the last one when it's left out. */
export function leavePrefab(index?: number) {
  const { project } = store.state;
  const back = trail.get();
  let at = index ?? back.length - 1;
  while (at >= 0 && !findScene(project, back[at]!)) at--;
  const to = at >= 0 ? back[at]! : mainScene(project)?.id;
  trail.set(back.slice(0, Math.max(at, 0)));
  if (to) store.editScene(to);
}

/** Moves a scene into Prefabs, or says why it can't go there. */
export function markPrefab(sceneId: string) {
  const scene = findScene(store.state.project, sceneId);
  const problem = store.setPrefab(sceneId, true);
  if (scene && problem)
    notify({
      title: `${scene.name} can't be a ${projectPrefabWord(store.state.project)}`,
      detail: problem,
      kind: "warning",
    });
}

/** A scene's root makes the whole scene a prefab; any other node becomes one, placed where it was. */
export function makePrefab(nodeId: string) {
  const found = locateNode(store.state.project, nodeId);
  if (!found || found.node.instance) return;
  if (found.node.id === found.scene.root?.id) markPrefab(found.scene.id);
  else store.saveAsPrefab(nodeId);
}

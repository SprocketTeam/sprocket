import { useEffect, type RefObject } from "react";
import { createRequest } from "../../extensions/requests.ts";
import { allNodes, findScene, isPrefab, locateNode, showsSubscenes } from "../../project/model.ts";
import { isInsideInstance, startSubscene, subsceneIds } from "../../project/instances.ts";
import { copyOf, copyPrefab } from "../../project/spawned.ts";
import { editedScene, store } from "../../project/store.ts";
import { enterLiveGroup } from "./liveGroup.ts";
import { leavePrefab, openScene } from "./prefabMode.ts";

// Like groups in Google Slides: a placed scene or a Subscenes node picks up whole on a click, a
// double-click opens it at the node under the pointer, and Escape or a click outside goes back up.

interface Entered {
  sceneId: string;
  groupId: string;
  prefab: boolean;
}

const entered = createRequest<Entered | null>(null);

/** What a click on a node selects: inside a placed scene, a subscene, or a spawned copy, the node that holds it. */
export const selectionOf = (id: string) =>
  copyOf(id) ?? (isInsideInstance(id) ? id.split("/")[0]! : id);

/** Opens the placed scene or subscene a drawn node is (or is in), selecting the node it's under there. */
export function enterGroup(id: string) {
  const { project } = store.state;
  const copy = copyOf(id);
  const prefab = copy && copyPrefab(store.state, id);
  if (prefab) {
    openScene(prefab.id);
    const within = id.slice(copy.length + 1);
    store.select(locateNode(project, within) ? within : prefab.root!.id);
    entered.set({ sceneId: prefab.id, groupId: copy, prefab: isPrefab(project, prefab) });
    return true;
  }
  const parts = id.split("/");
  const group = locateNode(project, parts[0]!)?.node;
  if (!group || !(group.instance || showsSubscenes(group.type))) return false;
  // Ids inside are `<group>/<node>`, and a Subscenes node's shown subscene adds a key: `<group>/L/<node>`.
  const subscene = showsSubscenes(group.type);
  // While it runs in here, it's used in place (ADR 0028).
  if (subscene && enterLiveGroup(group.id)) return true;
  const sceneId = subscene
    ? subsceneIds(project, group)[startSubscene(project, group)]
    : group.instance;
  const scene = sceneId ? findScene(project, sceneId) : undefined;
  if (!scene?.root) return false;
  const inner = parts[subscene ? 2 : 1];
  openScene(scene.id);
  store.select(inner && locateNode(project, inner) ? inner : scene.root.id);
  entered.set({ sceneId: scene.id, groupId: group.id, prefab: isPrefab(project, scene) });
  return true;
}

/** Goes back up to the scene the open group is in, with the group selected; `clicked` only for
 * one opened with a double-click. */
export function leaveGroup(clicked = false) {
  const { project } = store.state;
  const scene = editedScene(store.state);
  const at = entered.get();
  if (at && scene?.id === at.sceneId) {
    entered.set(null);
    if (at.prefab) leavePrefab();
    store.select(at.groupId);
    return true;
  }
  if (clicked || !scene?.parent) return false;
  const owner = findScene(project, scene.parent);
  const holder = allNodes(owner?.root ?? null).find((n) => showsSubscenes(n.type)) ?? owner?.root;
  if (!holder) return false;
  store.select(holder.id);
  return true;
}

/** Forgets an open group once a different scene shows; the opened one takes focus, for Escape. */
export function useGroupScene(
  sceneId: string | undefined,
  focus: RefObject<HTMLElement | null>,
  ready = true,
) {
  useEffect(() => {
    const at = entered.get();
    if (!at || sceneId === undefined) return;
    if (at.sceneId !== sceneId) entered.set(null);
    else if (ready) focus.current?.focus({ preventScroll: true });
  }, [sceneId, focus, ready]);
}

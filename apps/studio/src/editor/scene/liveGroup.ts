import { createRequest } from "../../extensions/requests.ts";
import { editState } from "../../project/editState.ts";
import { findNode, locateNode, showsSubscenes } from "../../project/model.ts";
import { shownSceneId, store, type StudioState } from "../../project/store.ts";

// A subscene opened inside its parent while the project runs: it takes presses and keys right in
// the Scene view, as in the game. It lasts while its Subscenes or Subpages node stays selected.

const opened = createRequest<string | null>(null);

export const liveGroup = opened.get;
export const useLiveGroup = opened.useValue;

/** Whether the Scene view shows this node's subscene running, so it can be used there. */
export function canUseLive(s: StudioState, id: string) {
  const at = editState(s).running ? locateNode(s.project, id) : undefined;
  return (
    !!at &&
    showsSubscenes(at.node.type) &&
    at.scene.id === s.playingScene &&
    at.scene.id === shownSceneId(s)
  );
}

let unwatch = () => {};

export function leaveLiveGroup() {
  unwatch();
  unwatch = () => {};
  if (opened.get()) opened.set(null);
}

export function enterLiveGroup(id: string) {
  if (opened.get() === id) return true;
  if (!canUseLive(store.state, id)) return false;
  leaveLiveGroup();
  store.select(id);
  opened.set(id);
  unwatch = store.subscribe(() => {
    if (store.state.selectedId !== id || !canUseLive(store.state, id)) leaveLiveGroup();
  });
  return true;
}

/** Whether an element is drawn by the subscene being used, so the editor leaves its events alone. */
export function inLiveGroup(el: Element) {
  const id = opened.get();
  if (!id) return false;
  for (
    let at = el.closest("[data-node]");
    at;
    at = at.parentElement?.closest("[data-node]") ?? null
  )
    if (at.getAttribute("data-node")!.startsWith(`${id}/`)) return true;
  return false;
}

/** The name of the subscene a Subscenes or Subpages node shows now. */
export const liveSubscene = (s: StudioState, id: string) =>
  findNode(s.playingTree, id)?.children[0]?.name ?? "";

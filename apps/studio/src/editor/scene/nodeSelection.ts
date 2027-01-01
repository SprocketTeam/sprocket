import { findNode, findParent, isA, type SceneNode } from "../../project/model.ts";
import { nodeInScene } from "../../project/spawned.ts";
import { sceneRows } from "../../project/session.ts";
import { editedScene, store, useStudio } from "../../project/store.ts";
import { createRequest } from "../../extensions/requests.ts";
import { kept } from "../../hot.ts";

/** The picked nodes, and the one that keys move from and the Inspector shows. */
export type NodeSelection = { ids: ReadonlySet<string>; lead: string | null };

export const NO_SELECTION: NodeSelection = { ids: new Set(), lead: null };

/** The nodes picked together in the scene tree and the scene view; the store's selected node leads. */
export const nodeSelection = kept(import.meta.hot, "nodeSelection", () =>
  createRequest<NodeSelection>(NO_SELECTION),
);

/** The set only counts while the store's selected node leads it. */
export function currentSelection(sel: NodeSelection, selectedId: string): NodeSelection {
  if (sel.lead === selectedId && sel.ids.has(selectedId)) return sel;
  const id = selectedId || null;
  return { ids: new Set(id ? [id] : []), lead: id };
}

/** Saves the picked nodes and selects the one that leads them. */
export function applySelection(next: NodeSelection) {
  const lead = next.lead && next.ids.has(next.lead) ? next.lead : ([...next.ids].at(-1) ?? null);
  nodeSelection.set({ ...next, lead });
  if (lead) store.select(lead);
  else store.deselect();
}

/** A Shift-click in a scene view: adds the node to the ones picked before the press, or takes it out. */
export function toggleNode(before: NodeSelection, id: string) {
  const ids = new Set(before.ids);
  if (!ids.delete(id)) ids.add(id);
  applySelection({ ids, lead: id });
}

/** What moves when this node does: the picked 2D nodes, without the ones a picked parent carries along. */
export function moversWith(id: string): string[] {
  const { ids } = currentSelection(nodeSelection.get(), store.state.selectedId);
  if (!ids.has(id)) return [id];
  const root = editedScene(store.state)?.root ?? null;
  const moves = (other: string) => {
    const node = nodeInScene(store.state, other);
    return !!node && isA(node.type, "Node2D");
  };
  const carried = (other: string) => {
    for (let up = findParent(root, other); up; up = findParent(root, up.id))
      if (ids.has(up.id) && moves(up.id)) return true;
    return false;
  };
  return [...ids].filter((other) => moves(other) && !carried(other));
}

/** The picked nodes besides the selected one. */
export function useOtherPicked() {
  const sel = nodeSelection.useValue();
  const selectedId = useStudio((s) => s.selectedId);
  return [...currentSelection(sel, selectedId).ids].filter((id) => id !== selectedId);
}

export function useNodePicked(id: string) {
  const sel = nodeSelection.useValue();
  const selectedId = useStudio((s) => s.selectedId);
  const { ids } = currentSelection(sel, selectedId);
  return ids.size > 1 && ids.has(id);
}

export function selectAllNodes(root: SceneNode) {
  const order = sceneRows(root, []).map((r) => r.node.id);
  const selectedId = store.state.selectedId;
  const lead = order.includes(selectedId) ? selectedId : (order[0] ?? null);
  nodeSelection.set({ ids: new Set(order), lead });
  if (lead) store.select(lead);
}

/** The nodes picked together, the selected one first. */
export function usePickedNodes(): SceneNode[] {
  const root = useStudio((s) => editedScene(s)?.root ?? null);
  const selectedId = useStudio((s) => s.selectedId);
  const others = useOtherPicked();
  return others.length ? [selectedId, ...others].flatMap((id) => findNode(root, id) ?? []) : [];
}

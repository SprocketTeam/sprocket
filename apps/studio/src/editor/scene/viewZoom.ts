import { createContext } from "react";
import { createRequest } from "../../extensions/requests.ts";
import { findNode, findParent, isA, locateNode } from "../../project/model.ts";
import { store } from "../../project/store.ts";

/** Screen pixels per game pixel where 2D nodes draw: the Scene panel's zoom, or a stage's scale. */
export const ViewZoom = createContext(1);

/** Whether the Scene view draws nodes that are turned off (Visible is off), faintly. */
export const showHidden = createRequest(false);

/** Whether a node draws: a turned-off one only while editing with Show Hidden Nodes on. */
export function useDrawn(visible: unknown, editing: boolean) {
  const shown = showHidden.useValue();
  return !!visible || (editing && shown);
}

/** The scale a node's 2D parents put on it, multiplied together. */
export function parentScale(id: string) {
  const root = locateNode(store.state.project, id)?.scene.root ?? null;
  let total = 1;
  for (let n = findParent(root, id); n; n = findParent(root, n.id))
    if (isA(n.type, "Node2D"))
      total *=
        Math.max(Math.abs(Number(n.props.scaleX ?? 1)), Math.abs(Number(n.props.scaleY ?? 1))) || 1;
  return findNode(root, id) ? total : 1;
}

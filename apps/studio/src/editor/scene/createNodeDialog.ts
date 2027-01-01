import { emit } from "../../listeners.ts";
import { findNode, findParent, sceneKind, type SceneNode } from "../../project/model.ts";

export type CreateNodeMode =
  | { kind: "add"; parentId: string | null; afterId?: string }
  | { kind: "change"; nodeId: string };

let request: CreateNodeMode | null = null;
const listeners = new Set<() => void>();

export const createNodeRequest = {
  get: () => request,
  set: (next: CreateNodeMode | null) => {
    request = next;
    emit(listeners);
  },
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

/** The kind of node that starts folded: controls for a spot on a game screen, 2D nodes for one on a page. */
export function otherKind(root: SceneNode, at: string | null): "Control" | "Node2D" {
  for (let n = at ? findNode(root, at) : undefined; n; n = findParent(root, n.id))
    if (n.type === "Canvas") return "Control";
  return sceneKind({ root }) === "2d" ? "Control" : "Node2D";
}

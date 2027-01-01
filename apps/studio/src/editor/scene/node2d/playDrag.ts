import { type PropValue, type SceneNode } from "../../../project/model.ts";
import { emitSignal, holdNode, setLiveProp } from "../runner.ts";
import { parentSpace } from "../space.ts";

export const wrapperOf = (e: React.SyntheticEvent) =>
  (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-node]")!;

// While playing: a Draggable node follows the pointer in its parent's space, and says when it's
// picked up and dropped.
export function drag(
  e: React.PointerEvent,
  node: SceneNode,
  liveId: string,
  group: string,
  at: Record<string, PropValue>,
) {
  if (e.button !== 0) return;
  e.stopPropagation();
  e.preventDefault();
  const grip = e.currentTarget as HTMLElement;
  grip.setPointerCapture(e.pointerId);
  const toLocal = parentSpace(wrapperOf(e));
  const from = { x: e.clientX, y: e.clientY };
  const start = { x: Number(at.x) || 0, y: Number(at.y) || 0 };
  const axis = at["draggable.axis"];
  let now = start;
  holdNode(liveId, true);
  emitSignal(node.name, "dragStarted", [], group, node.id);
  const move = (ev: PointerEvent) => {
    const d = toLocal(ev.clientX - from.x, ev.clientY - from.y);
    now = {
      x: axis === "y" ? start.x : Math.round(start.x + d.x),
      y: axis === "x" ? start.y : Math.round(start.y + d.y),
    };
    if (axis !== "y") setLiveProp(liveId, "x", now.x);
    if (axis !== "x") setLiveProp(liveId, "y", now.y);
  };
  const end = () => {
    grip.removeEventListener("pointermove", move);
    grip.removeEventListener("pointerup", end);
    grip.removeEventListener("pointercancel", end);
    holdNode(liveId, false);
    emitSignal(node.name, "dropped", [now.x, now.y], group, node.id);
  };
  grip.addEventListener("pointermove", move);
  grip.addEventListener("pointerup", end);
  grip.addEventListener("pointercancel", end);
}

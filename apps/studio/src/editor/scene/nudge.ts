import type { KeyboardEvent } from "react";
import { isA } from "../../project/model.ts";
import { store } from "../../project/store.ts";
import { defaultsOf } from "../../project/style.ts";
import { nodeInScene } from "../../project/spawned.ts";
import { changePropsOn } from "./changeProps.ts";
import { moversWith } from "./nodeSelection.ts";
import { tidy } from "./viewMath.ts";

const NUDGE: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

// Arrow keys move the selected 2D nodes by 1, or by 10 with Shift.
export function nudge(e: KeyboardEvent, id: string) {
  const dir = NUDGE[e.key];
  if (!dir || e.altKey || e.metaKey || e.ctrlKey) return;
  const nodes = moversWith(id).flatMap((other) => nodeInScene(store.state, other) ?? []);
  if (!nodes.some((n) => isA(n.type, "Node2D"))) return;
  e.preventDefault();
  e.stopPropagation();
  const by = e.shiftKey ? 10 : 1;
  changePropsOn(
    new Map(
      nodes.map((node) => {
        const p = { ...defaultsOf(node.type), ...node.props };
        const x = tidy(Number(p.x) + dir[0] * by);
        const y = tidy(Number(p.y) + dir[1] * by);
        return [node.id, { x, y }];
      }),
    ),
  );
}

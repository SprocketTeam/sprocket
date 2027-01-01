import { createRequest } from "../../extensions/requests.ts";
import type { Rect } from "./viewMath.ts";

/** A line through what a dragged node lines up with, from one end to the other. */
export interface SnapLine {
  axis: "x" | "y";
  at: number;
  from: number;
  to: number;
}

/** The lines the Scene view shows during a drag, in its panel's pixels. */
export const snapLines = createRequest<{ board: string; lines: SnapLine[] } | null>(null);

// Adding 0 turns -0 into 0.
export const toStep = (n: number, step: number) => Math.round(n / step) * step + 0;

const AXES = {
  x: { size: "w", cross: "y", crossSize: "h" },
  y: { size: "h", cross: "x", crossSize: "w" },
} as const;

const THIRDS = [0, 0.5, 1];

/** How far to shift `box` so an edge or its middle lines up with the nearest of `others`, when one is `within`. */
export function snapToBoxes(
  box: Rect,
  others: readonly Rect[],
  within: number,
  axes: readonly ("x" | "y")[] = ["x", "y"],
): { x: number | null; y: number | null; lines: SnapLine[] } {
  const by = { x: null as number | null, y: null as number | null };
  for (const axis of axes) {
    const { size } = AXES[axis];
    for (const other of others)
      for (const theirs of THIRDS)
        for (const mine of THIRDS) {
          // Edges line up with edges, and middles with middles.
          if ((theirs === 0.5) !== (mine === 0.5)) continue;
          const d = other[axis] + other[size] * theirs - (box[axis] + box[size] * mine);
          if (Math.abs(d) <= within && (by[axis] === null || Math.abs(d) < Math.abs(by[axis])))
            by[axis] = d;
        }
  }
  const moved = { ...box, x: box.x + (by.x ?? 0), y: box.y + (by.y ?? 0) };
  const lines = new Map<string, SnapLine>();
  for (const axis of axes) {
    if (by[axis] === null) continue;
    const { size, cross, crossSize } = AXES[axis];
    for (const other of others)
      for (const share of THIRDS) {
        const at = other[axis] + other[size] * share;
        const meets = share === 0.5 ? [0.5] : [0, 1];
        if (!meets.some((s) => Math.abs(moved[axis] + moved[size] * s - at) < 0.5)) continue;
        const key = `${axis}${Math.round(at)}`;
        const was = lines.get(key);
        const ends = [moved, other].flatMap((r) => [r[cross], r[cross] + r[crossSize]]);
        lines.set(key, {
          axis,
          at,
          from: Math.min(...ends, was?.from ?? Infinity),
          to: Math.max(...ends, was?.to ?? -Infinity),
        });
      }
  }
  return { ...by, lines: [...lines.values()] };
}

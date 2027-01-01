import { easeAt, type Ease } from "@sprocket/lang";
import type { TransitionDirection, TransitionOrder } from "../../project/model.ts";

/** Tops within this many screen pixels are one row, so they move together. */
const ROW = 4;

export interface Timing {
  delay: number;
  duration: number;
}

/**
 * When each piece of a cascade moves, from its top on screen: the first row, then the next one
 * `stagger` later, spaced closer when there are too many rows to fit. Leaving pieces go in the
 * first part of `total`; arriving ones start a little after and the last lands right at `total`.
 */
export function cascadeTimes(
  tops: number[],
  total: number,
  phase: "out" | "in",
  stagger: number,
  order: TransitionOrder = "top-down",
): Timing[] {
  const rows: number[] = [];
  for (const top of [...tops].sort((a, b) => a - b))
    if (!rows.length || top - rows[rows.length - 1]! > ROW) rows.push(top);
  const rank = (top: number) => {
    let at = 0;
    for (let i = 0; i < rows.length; i++) if (top >= rows[i]!) at = i;
    return order === "top-down" ? at : rows.length - 1 - at;
  };
  const gaps = rows.length - 1;
  const step = gaps ? Math.min(stagger, ((phase === "out" ? 0.25 : 0.3) * total) / gaps) : 0;
  const start = phase === "out" ? 0 : 0.2 * total;
  const duration = phase === "out" ? 0.45 * total : total - start - gaps * step;
  return tops.map((top) => ({ delay: start + rank(top) * step, duration }));
}

/** Which way the old frame moves on screen, as a unit step; the new one comes from the other side. */
export function moveStep(toward: TransitionDirection, direction: 1 | -1) {
  const [x, y] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[toward];
  return { x: x! * direction, y: y! * direction };
}

/** An ease as a CSS timing function, sampled with linear() so back, bounce and elastic match tweens. */
export function cssEase(ease: Ease): string {
  if (ease === "linear") return "linear";
  const steps = ease === "easeIn" || ease === "easeOut" || ease === "easeInOut" ? 24 : 60;
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const v = easeAt(ease, i / steps);
    return String(Math.round(v * 10000) / 10000);
  });
  return `linear(${points.join(", ")})`;
}

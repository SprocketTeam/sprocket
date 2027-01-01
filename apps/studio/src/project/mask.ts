import { anchorPoint, type PropValue } from "./model.ts";

/** The CSS clip-path of a Mask2D, measured from its anchor. */
export function maskClip(p: Record<string, PropValue>): string {
  const size = (v: PropValue | undefined) => Math.max(0, Number(v) || 0);
  const [w, h] = [size(p.width), size(p.height)];
  const at = anchorPoint(p.anchor);
  if (p.shape === "circle")
    return `ellipse(${w / 2}px ${h / 2}px at ${(0.5 - at.x) * w}px ${(0.5 - at.y) * h}px)`;
  // The node's own box is 0 by 0 at its anchor, so its edges are insets below 0.
  const edges = [-at.y * h, -(1 - at.x) * w, -(1 - at.y) * h, -at.x * w].map((n) => `${n || 0}px`);
  const round = size(p.borderRadius);
  return `inset(${edges.join(" ")}${round ? ` round ${round}px` : ""})`;
}

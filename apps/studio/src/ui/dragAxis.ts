export type DragAxis = "x" | "y";

// How much further the other way a drag has to go to change axis, so a diagonal doesn't flicker.
const SLACK = 4;

/** The axis a drag has gone further along, given the one it was on. */
export function dragAxis(dx: number, dy: number, was: DragAxis | null): DragAxis {
  const lead = Math.abs(dx) - Math.abs(dy);
  if (was === "x") return lead < -SLACK ? "y" : "x";
  if (was === "y") return lead > SLACK ? "x" : "y";
  return lead >= 0 ? "x" : "y";
}

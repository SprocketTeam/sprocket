import { createRequest } from "../../extensions/requests.ts";
import { motionReduced } from "../../motion.ts";

const STILL = { x: 0, y: 0 };

/** How far a shaking camera's view is pushed off its place, in game pixels. */
export const gameShake = createRequest(STILL);

export function setGameShake(x: number, y: number) {
  const next = (x || y) && !motionReduced() ? { x, y } : STILL;
  if (next !== gameShake.get()) gameShake.set(next);
}

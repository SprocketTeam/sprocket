import { useRef } from "react";

const HOLD_MS = 600;
// Browsers repeat dragover for a pointer that rests, the slowest about three times a second.
const LEFT_MS = 400;

/** Opens a closed row that a drag rests on, so things can go inside. Call it on every dragover, with the closed row's id. */
export function useHoldToOpen(open: (id: string) => void) {
  const held = useRef<{ id: string; since: number; last: number } | null>(null);
  return (id: string | null) => {
    const now = performance.now();
    const at = held.current;
    if (!id) held.current = null;
    else if (at?.id !== id || now - at.last > LEFT_MS) held.current = { id, since: now, last: now };
    else if (now - at.since > HOLD_MS) {
      held.current = null;
      open(id);
    } else at.last = now;
  };
}

import { emit } from "../listeners.ts";
import { kept } from "../hot.ts";

// Typed text reaches the project once typing pauses; a save can't wait for that.
const pending = kept(import.meta.hot, "pending", () => new Set<() => void>());

export function registerPendingEdit(flush: () => void) {
  pending.add(flush);
  return () => void pending.delete(flush);
}

export const settleEdits = () => emit([...pending]);

import { useSyncExternalStore } from "react";
import { emit } from "../../listeners.ts";
import type { PropValue } from "../../project/model.ts";

/** The Animation panel's playhead, shown on its Sprite in the Scene view while editing. */
export interface AnimationPreview {
  spriteId: string;
  animation: string;
  time: number;
  /** What scripts change on it by then, as its animation passes its events. */
  changes?: Record<string, PropValue>;
}

const same = (a: AnimationPreview["changes"], b: AnimationPreview["changes"]) =>
  JSON.stringify(a) === JSON.stringify(b);

let current: AnimationPreview | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function setAnimationPreview(next: AnimationPreview | null) {
  if (
    next === current ||
    (next &&
      current &&
      next.spriteId === current.spriteId &&
      next.animation === current.animation &&
      next.time === current.time &&
      same(next.changes, current.changes))
  )
    return;
  current = next;
  emit(listeners);
}

/** Only the previewed sprite re-renders as the playhead moves. */
export const useAnimationPreview = (spriteId: string) =>
  useSyncExternalStore(subscribe, () => (current?.spriteId === spriteId ? current : null));

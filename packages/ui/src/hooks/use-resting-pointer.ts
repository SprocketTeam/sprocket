import { useCallback, type Ref } from "react";

/**
 * Keeps a menu's highlight when a submenu closes under a pointer that didn't move. ui-sdk
 * (0.1.0-beta.26) reads that as the pointer leaving the menu, and highlights nothing.
 */
export function useRestingPointer<T extends HTMLElement>(own: Ref<T> | undefined) {
  return useCallback(
    (el: T | null) => {
      const undo = typeof own === "function" ? own(el) : undefined;
      if (own && typeof own !== "function") own.current = el;
      const stop = el ? ignoreRestingLeave(el) : undefined;
      return () => {
        stop?.();
        if (typeof undo === "function") undo();
        else if (typeof own === "function") own(null);
        else if (own) own.current = null;
      };
    },
    [own],
  );
}

export function ignoreRestingLeave(el: HTMLElement) {
  let at: { x: number; y: number } | undefined;
  const listeners = new AbortController();
  const { signal } = listeners;
  const seen = (event: PointerEvent) => (at = { x: event.clientX, y: event.clientY });
  el.addEventListener("pointerenter", seen, { signal });
  el.addEventListener("pointermove", seen, { signal });
  el.addEventListener(
    "pointerleave",
    (event) => {
      // React hears of leaves from the page, and not of this one, so it's stopped here.
      if (event.target === el && at?.x === event.clientX && at.y === event.clientY)
        event.stopImmediatePropagation();
    },
    { capture: true, signal },
  );
  return () => listeners.abort();
}

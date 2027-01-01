import { useEffect, useRef, type RefObject } from "react";

// Mod+= / Mod+- / Mod+0 zoom whichever canvas (blocks, scene view, Game) has focus or was last
// clicked; anywhere else they do nothing, rather than zooming the page.

export interface ZoomActions {
  zoom: (dir: 1 | -1) => void;
  reset: () => void;
}

interface Target {
  element: RefObject<HTMLElement | null>;
  actions: RefObject<ZoomActions>;
}

const targets = new Set<Target>();
let last: Target | null = null;

const shown = (el: HTMLElement | null): el is HTMLElement =>
  !!el?.isConnected && el.getClientRects().length > 0;

const containing = (node: EventTarget | null) =>
  node instanceof Node
    ? ([...targets].find((t) => t.element.current?.contains(node)) ?? null)
    : null;

// Picking Zoom In from a menu or the palette mustn't forget the canvas it's for.
const PASSING = '[role="menubar"], [role="menu"], [role="dialog"]';

if (typeof document !== "undefined")
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.target instanceof Element && e.target.closest(PASSING)) return;
      last = containing(e.target);
    },
    true,
  );

export function activeZoom(): ZoomActions | null {
  if (targets.size === 0) return null;
  const focused = containing(document.activeElement);
  if (focused && shown(focused.element.current)) return focused.actions.current;
  if (last && targets.has(last) && shown(last.element.current)) return last.actions.current;
  return null;
}

/** Makes an element a target for the zoom keys. */
export function useZoomTarget(element: RefObject<HTMLElement | null>, actions: ZoomActions) {
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });
  useEffect(() => {
    const target: Target = { element, actions: latest };
    targets.add(target);
    return () => {
      targets.delete(target);
      if (last === target) last = null;
    };
  }, [element]);
}

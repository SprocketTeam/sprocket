import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

// The scroll box's p-6.
const PAD = 24;

interface Anchor {
  x: number;
  y: number;
}

/**
 * Cmd/Ctrl-wheel and trackpad pinch step through `zooms`, keeping the point under the cursor in place.
 * With `smooth`, they zoom continuously between its min and max instead.
 */
export function useWheelZoom(
  ref: RefObject<HTMLElement | null>,
  zoom: number,
  zooms: readonly number[],
  setZoom: (zoom: number) => void,
  smooth?: { min: number; max: number },
) {
  const latest = useRef({ zoom, zooms, setZoom, smooth });
  const anchor = useRef<Anchor | null>(null);
  const shown = useRef(zoom);
  const wheel = useRef(0);
  const pinch = useRef(1);
  useEffect(() => {
    latest.current = { zoom, zooms, setZoom, smooth };
  });

  // No deps: the scroll box can mount after a loading state.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const zoomAt = (next: number, clientX: number, clientY: number) => {
      const r = el.getBoundingClientRect();
      const x = Number.isFinite(clientX) ? clientX - r.left : r.width / 2;
      const y = Number.isFinite(clientY) ? clientY - r.top : r.height / 2;
      anchor.current = { x, y };
      // Several events can land before a render, so each builds on the last.
      latest.current.zoom = next;
      latest.current.setZoom(next);
    };
    const stepAt = (by: 1 | -1, clientX: number, clientY: number) => {
      const { zoom, zooms } = latest.current;
      const next =
        by > 0 ? zooms.find((z) => z > zoom) : [...zooms].reverse().find((z) => z < zoom);
      if (next) zoomAt(next, clientX, clientY);
    };
    const scaleAt = (factor: number, clientX: number, clientY: number) => {
      const { zoom, smooth } = latest.current;
      const next = Math.min(smooth!.max, Math.max(smooth!.min, zoom * factor));
      if (next !== zoom) zoomAt(next, clientX, clientY);
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === 1 ? 33 : 1);
      if (latest.current.smooth)
        return scaleAt(
          Math.exp(-Math.max(-100, Math.min(100, delta)) * 0.01),
          e.clientX,
          e.clientY,
        );
      wheel.current += delta;
      if (Math.abs(wheel.current) < 40) return;
      stepAt(wheel.current < 0 ? 1 : -1, e.clientX, e.clientY);
      wheel.current = 0;
    };

    // Safari and the desktop app's WebKit send pinches as gesture events, not Ctrl-wheel.
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      pinch.current = 1;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const g = e as Event & { scale: number; clientX: number; clientY: number };
      if (latest.current.smooth) {
        scaleAt(g.scale / pinch.current, g.clientX, g.clientY);
        pinch.current = g.scale;
        return;
      }
      if (g.scale > pinch.current * 1.25) {
        pinch.current = g.scale;
        stepAt(1, g.clientX, g.clientY);
      } else if (g.scale < pinch.current / 1.25) {
        pinch.current = g.scale;
        stepAt(-1, g.clientX, g.clientY);
      }
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onGestureStart);
    el.addEventListener("gesturechange", onGestureChange);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
    };
  });

  useLayoutEffect(() => {
    const el = ref.current;
    const a = anchor.current;
    const ratio = zoom / shown.current;
    shown.current = zoom;
    if (!el || !a) return;
    anchor.current = null;
    el.scrollLeft = (el.scrollLeft + a.x - PAD) * ratio + PAD - a.x;
    el.scrollTop = (el.scrollTop + a.y - PAD) * ratio + PAD - a.y;
  }, [ref, zoom]);
}

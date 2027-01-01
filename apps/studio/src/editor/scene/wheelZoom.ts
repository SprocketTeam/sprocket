import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/** "fit" shows the whole screen, "fill" covers the panel; a number is screen pixels per app pixel. */
export type Zoom = "fit" | "fill" | number;

const STEPS = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
export const MIN_ZOOM = STEPS[0]!;
export const MAX_ZOOM = STEPS.at(-1)!;
export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

export const stepFrom = (scale: number, dir: 1 | -1) =>
  dir > 0
    ? (STEPS.find((s) => s > scale + 0.001) ?? MAX_ZOOM)
    : (STEPS.findLast((s) => s < scale - 0.001) ?? MIN_ZOOM);

// Pinch on a trackpad (or Ctrl/Command and the wheel) zooms around the pointer.
export function useWheelZoom(
  ref: RefObject<HTMLElement | null>,
  scale: number,
  onZoom: ((scale: number) => void) | undefined,
) {
  const anchor = useRef<{ x: number; y: number; px: number; py: number; from: number } | null>(
    null,
  );
  const latest = useRef({ scale, onZoom });
  useLayoutEffect(() => {
    latest.current = { scale, onZoom };
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const zoomAt = (next: number, clientX: number, clientY: number) => {
      const { scale, onZoom } = latest.current;
      if (!onZoom || next === scale) return;
      const box = el.getBoundingClientRect();
      const px = clientX - box.left;
      const py = clientY - box.top;
      anchor.current = { x: el.scrollLeft + px, y: el.scrollTop + py, px, py, from: scale };
      onZoom(next);
    };
    const wheel = (e: WheelEvent) => {
      const { scale, onZoom } = latest.current;
      if (!onZoom || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      zoomAt(clampZoom(scale * Math.exp(-e.deltaY * 0.01)), e.clientX, e.clientY);
    };
    // Safari and the desktop app's WebKit send pinches as gesture events, not Ctrl-wheel.
    let start = 1;
    const gestureStart = (e: Event) => {
      if (!latest.current.onZoom) return;
      e.preventDefault();
      start = latest.current.scale;
    };
    const gestureChange = (e: Event) => {
      if (!latest.current.onZoom) return;
      e.preventDefault();
      const g = e as Event & { scale: number; clientX: number; clientY: number };
      zoomAt(clampZoom(start * g.scale), g.clientX, g.clientY);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("gesturestart", gestureStart);
    el.addEventListener("gesturechange", gestureChange);
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("gesturestart", gestureStart);
      el.removeEventListener("gesturechange", gestureChange);
    };
  }, [ref]);
  useLayoutEffect(() => {
    const el = ref.current;
    const a = anchor.current;
    if (!el || !a) return;
    anchor.current = null;
    const k = scale / a.from;
    el.scrollLeft = a.x * k - a.px;
    el.scrollTop = a.y * k - a.py;
  }, [ref, scale]);
}

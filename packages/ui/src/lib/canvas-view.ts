import { createViewport, type Viewport } from "@ui-sdk/core";
import { createHost } from "./canvas-host.ts";

export type { Viewport };

export interface CanvasViewOptions {
  min?: number;
  max?: number;
  /** Zooms in whole steps when it fits, so every pixel of a picture is the same size. */
  pixels?: boolean;
  /** The zooms that the buttons go between. */
  steps?: readonly number[];
}

export interface PictureSize {
  width: number;
  height: number;
}

const STEPS = [
  0.05, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256,
];
const MARGIN = 24;
/** How much of a picture always stays in view, in screen pixels. */
const KEPT = 48;

/**
 * A canvas that pans and zooms in a frame, on `createViewport`. The view is outside React state,
 * so nothing renders while it moves: `subscribe` places the canvas. With a picture's size, the
 * whole picture shows until someone moves it, and some of it always stays in view.
 */
export function createCanvasView(
  size: PictureSize | null,
  { min = STEPS[0]!, max = 256, pixels = true, steps = STEPS }: CanvasViewOptions = {},
) {
  let frame: HTMLElement | null = null;
  let picture = size;
  let fitted = !!size;
  const host = createHost<{ view: Viewport }>({ view: { x: 0, y: 0, zoom: 1 } });
  const viewport = createViewport(host.context, {
    key: "view",
    surface: () => frame,
    minZoom: () => min,
    maxZoom: () => max,
    set: ({ x, y, zoom }) => {
      fitted = false;
      if (!picture) {
        host.set({ view: { x, y, zoom } });
        return true;
      }
      const [w, h] = [frame?.clientWidth ?? 0, frame?.clientHeight ?? 0];
      const keep = (at: number, length: number, room: number) =>
        Math.round(Math.min(room - KEPT, Math.max(KEPT - length * zoom, at)));
      host.set({ view: { x: keep(x, picture.width, w), y: keep(y, picture.height, h), zoom } });
      return true;
    },
  });

  const fit = () => {
    if (!frame?.clientWidth || !picture) return;
    const { width, height } = picture;
    const room = Math.min(
      (frame.clientWidth - MARGIN * 2) / width,
      (frame.clientHeight - MARGIN * 2) / height,
    );
    const wanted = pixels && room >= 1 ? Math.floor(room) : room;
    const zoom = Math.min(max, Math.max(min, wanted));
    host.set({
      view: {
        x: Math.round((frame.clientWidth - width * zoom) / 2),
        y: Math.round((frame.clientHeight - height * zoom) / 2),
        zoom,
      },
    });
    fitted = true;
  };

  const wheel = (e: WheelEvent) => {
    // A wheel that only goes one way pans across with Shift, where the browser doesn't do that.
    if (e.shiftKey && !e.deltaX && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? (frame?.clientWidth ?? 0) : 1;
      viewport.panBy(-e.deltaY * unit, 0, { reason: "wheel", event: e });
    } else viewport.wheel(e);
  };

  // The viewport would follow a pointer twice if a pinch gave it one that already pans.
  const followed = new Set<number>();
  const drop = (e: PointerEvent) => void followed.delete(e.pointerId);

  return {
    ...viewport,
    limits: { min, max },
    toCanvas: (clientX: number, clientY: number) => viewport.toCanvas(clientX, clientY),
    wheel,
    pointerdown: (e: PointerEvent) => {
      if (followed.has(e.pointerId)) return;
      followed.add(e.pointerId);
      viewport.pointerdown(e);
    },
    subscribe: host.subscribe,
    fit,
    /** To the next step in or out, around the middle of the frame. */
    step: (by: 1 | -1) => {
      const { zoom } = viewport.get();
      const next =
        by > 0
          ? (steps.find((z) => z > zoom + 1e-3 && z <= max) ?? max)
          : (steps.findLast((z) => z < zoom - 1e-3) ?? min);
      viewport.zoomTo(next);
    },
    resize: (next: PictureSize) => {
      if (next.width === picture?.width && next.height === picture.height) return;
      picture = next;
      if (fitted) fit();
    },
    /** Follows the frame's size, keeping its middle in the middle, and the wheel and pinches on it. */
    attach: (el: HTMLElement) => {
      frame = el;
      let width = el.clientWidth;
      let height = el.clientHeight;
      if (fitted) fit();
      const observer = new ResizeObserver(() => {
        // A hidden panel has no size, so its last one still counts.
        if (!el.clientWidth || !el.clientHeight) return;
        const [dx, dy] = [(el.clientWidth - width) / 2, (el.clientHeight - height) / 2];
        const shown = width > 0;
        width = el.clientWidth;
        height = el.clientHeight;
        if (picture && (fitted || !shown)) fit();
        else if (shown) viewport.panBy(dx, dy);
      });
      observer.observe(el);
      // Safari and the desktop app's WebKit send pinches as gesture events, not Ctrl-wheel.
      let scale = 1;
      const gesture = (e: Event) => {
        e.preventDefault();
        const g = e as Event & { scale: number; clientX: number; clientY: number };
        if (e.type === "gesturestart") scale = 1;
        else viewport.zoomBy(g.scale / scale, { x: g.clientX, y: g.clientY });
        scale = g.scale;
      };
      el.addEventListener("wheel", wheel, { passive: false });
      el.addEventListener("gesturestart", gesture);
      el.addEventListener("gesturechange", gesture);
      el.addEventListener("pointerup", drop, true);
      el.addEventListener("pointercancel", drop, true);
      return () => {
        el.removeEventListener("pointerup", drop, true);
        el.removeEventListener("pointercancel", drop, true);
        followed.clear();
        observer.disconnect();
        el.removeEventListener("wheel", wheel);
        el.removeEventListener("gesturestart", gesture);
        el.removeEventListener("gesturechange", gesture);
        host.release();
        frame = null;
      };
    },
  };
}

export type CanvasView = ReturnType<typeof createCanvasView>;

/** A length in the picture's pixels, in screen pixels at any zoom. */
export const px = (n: number) => `calc(var(--zoom) * ${n}px)`;

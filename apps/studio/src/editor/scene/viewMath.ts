/** Where the Scene panel looks: the world's origin lands at (x, y) in panel pixels. */
export interface View {
  x: number;
  y: number;
  zoom: number;
}

/** Two decimals, so a drag doesn't leave 13.333333333 behind. */
export const tidy = (n: number) => Math.round(n * 100) / 100;

/** A dragged value: two decimals, or whole while the snap key (Alt) is held. */
export const coord = (n: number, whole: boolean) => (whole ? Math.round(n) : tidy(n));

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Size {
  w: number;
  h: number;
}

/** The zooms that the buttons go between, from the smallest to the largest. */
export const VIEW_STEPS = [0.05, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16];
const clampViewZoom = (z: number) => Math.min(VIEW_STEPS.at(-1)!, Math.max(VIEW_STEPS[0]!, z));

export const toWorld = (view: View, p: Point): Point => ({
  x: (p.x - view.x) / view.zoom,
  y: (p.y - view.y) / view.zoom,
});

/** A view that doesn't depend on the panel's size: the world point in its middle, and the zoom. */
export interface Look {
  x: number;
  y: number;
  zoom: number;
}

export const lookOf = (view: View, panel: Size): Look => ({
  ...toWorld(view, { x: panel.w / 2, y: panel.h / 2 }),
  zoom: view.zoom,
});

export const viewOf = (look: Look, panel: Size): View => centerOn(look, panel, look.zoom);

export const centerOn = (p: Point, panel: Size, zoom: number): View => ({
  x: panel.w / 2 - p.x * zoom,
  y: panel.h / 2 - p.y * zoom,
  zoom,
});

const MARGIN = 48;

/** Fits a world rect in the panel with a margin, zooming in no further than `max`. */
export function fitRect(rect: Rect, panel: Size, max = 1): View {
  const room = (side: number) => Math.max(1, side - MARGIN * 2);
  const fits = [rect.w > 0 && room(panel.w) / rect.w, rect.h > 0 && room(panel.h) / rect.h].filter(
    (z): z is number => typeof z === "number",
  );
  const zoom = clampViewZoom(Math.min(max, ...fits));
  return centerOn({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }, panel, zoom);
}

export function unionRects(rects: Iterable<Rect>): Rect | null {
  let box: { l: number; t: number; r: number; b: number } | null = null;
  for (const r of rects) {
    if (!(r.w > 0 || r.h > 0)) continue;
    box = box
      ? {
          l: Math.min(box.l, r.x),
          t: Math.min(box.t, r.y),
          r: Math.max(box.r, r.x + r.w),
          b: Math.max(box.b, r.y + r.h),
        }
      : { l: r.x, t: r.y, r: r.x + r.w, b: r.y + r.h };
  }
  return box && { x: box.l, y: box.t, w: box.r - box.l, h: box.b - box.t };
}

/** What the player sees: the screen at the origin, or around a camera at its zoom. */
export function screenFrame(
  screen: Size,
  camera?: { x: number; y: number; zoom: number } | null,
): Rect {
  if (!camera) return { x: 0, y: 0, w: screen.w, h: screen.h };
  const w = screen.w / camera.zoom;
  const h = screen.h / camera.zoom;
  return { x: camera.x - w / 2, y: camera.y - h / 2, w, h };
}

/**
 * The view a scene opens with: a prefab, or a scene whose content is smaller than the screen,
 * fits its nodes (at most 100%); a level centers on the screen.
 */
export function openingView({
  prefab,
  content,
  frame,
  panel,
}: {
  prefab: boolean;
  content: Rect | null;
  frame: Rect;
  panel: Size;
}): View {
  const small = content && content.w < frame.w / 2 && content.h < frame.h / 2;
  if (content && (prefab || small)) return fitRect(content, panel, 1);
  if (prefab) return centerOn({ x: 0, y: 0 }, panel, 1);
  return fitRect(frame, panel, 2);
}

/** World pixels between grid dots, doubling or halving so they stay 16–64 pixels apart on screen. */
export function gridStep(zoom: number, base = 32) {
  let step = base;
  while (step * zoom < 16) step *= 2;
  while (step * zoom >= 64 && step > 1) step /= 2;
  return step;
}

/** The smallest a resize leaves a node on screen, so its handles don't pile up; zooming in allows smaller. */
export const GIZMO_MIN = 24;

/** Undoes the view's zoom and the parents' scale, so a handle keeps its size on screen. */
export function gizmoScale(zoom: number, parentScale = 1) {
  return 1 / Math.max(0.001, Math.abs(zoom * parentScale));
}

// What's drawn under `elements`, in world pixels; the handles and outlines don't count.
export function drawnRect(elements: Iterable<Element>, view: View, origin: DOMRect): Rect | null {
  const rects: Rect[] = [];
  for (const el of elements) {
    if (el.closest("[aria-hidden]")) continue;
    const r = el.getBoundingClientRect();
    const at = toWorld(view, { x: r.left - origin.left, y: r.top - origin.top });
    rects.push({ ...at, w: r.width / view.zoom, h: r.height / view.zoom });
  }
  return unionRects(rects);
}

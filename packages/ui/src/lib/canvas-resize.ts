import { createResize, type ResizeBox, type ResizeDraft, type ResizeHandle } from "@ui-sdk/core";
import { crossed, handlePoint, resizeBox, type Box, type Handle } from "./canvas-box.ts";
import {
  createHost,
  letGo,
  watchPress,
  type Drag,
  type DragEnd,
  type Held,
} from "./canvas-host.ts";

export interface Point {
  x: number;
  y: number;
}

/** A box as a drag or a key leaves it. */
export interface Resized {
  box: Box;
  handle: Handle;
  /** Where the dragged side or corner is, which a line needs more than its box. */
  point: Point;
  /** A side went past the other, which mirrors what's in the box. */
  mirror: { across: boolean; down: boolean };
  held: Held;
}

export interface ResizeOptions<Shown> {
  /** The box in your units, straight: a turned one as it is before it's turned. */
  box: Box;
  /** Your units for a point on screen, like a view's `toCanvas`. */
  toCanvas?: (clientX: number, clientY: number) => Point;
  /** Degrees the box is turned about its middle. The far side stays where it was. */
  turn?: number;
  /** The same for a distance, instead of `toCanvas` and `turn`, for a box in a space of its own. */
  toLocal?: (dx: number, dy: number) => Point;
  /** The part of the box that stays put, from 0 to 1 each way. The side across from the handle by default. */
  pivot?: (held: Held) => Point | undefined;
  /** Stops a side at the other instead of letting it past. */
  keepSides?: boolean;
  /** Where the box can be. */
  bounds?: { width: number; height: number };
  max?: { width: number; height: number };
  /** Shift is for `land` and `fit` to read, and doesn't keep the shape. */
  freeShape?: boolean;
  /** Puts the dragged side or corner on a grid or beside something, and says what to show for it. */
  land?: (point: Point, held: Held, handle: Handle) => Point & Shown;
  /** The last word on the box, like whole pixels. */
  fit?: (box: Box, held: Held, at: { client: Point; key: boolean }) => Box;
  /** What an arrow key moves a side by. 1 by default, and ten times that with Shift. */
  step?: number;
  onStep: (next: Resized & Shown) => void;
  /** The drop, or a key. */
  onResize: (next: Resized & Shown, reason: "drag" | "key") => void;
  onEnd?: (end: DragEnd) => void;
  /** What screen readers hear once it's resized. */
  say?: (box: Box) => string;
}

const IT = "it";
const EXACT = 1e-9;
const NO_KEYS: Held = { shift: false, alt: false, mod: false };

const toBox = (b: ResizeBox): Box => ({ x: b.x, y: b.y, w: b.width, h: b.height });
const fromBox = (b: Box): ResizeBox => ({ x: b.x, y: b.y, width: b.w, height: b.h });
const same = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) < EXACT &&
  Math.abs(a.y - b.y) < EXACT &&
  Math.abs(a.w - b.w) < EXACT &&
  Math.abs(a.h - b.h) < EXACT;

const turned = (p: Point, degrees: number): Point => {
  const a = (degrees * Math.PI) / 180;
  return { x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) };
};

/** A turned box after a resize, moved so the far side is still where it was drawn. */
export function keepFarSide(from: Box, box: Box, turn: number): Box {
  if (!turn) return box;
  // It turns about its middle, which moved.
  const by = {
    x: box.x + box.w / 2 - (from.x + from.w / 2),
    y: box.y + box.h / 2 - (from.y + from.h / 2),
  };
  const drawn = turned(by, turn);
  return { ...box, x: box.x + drawn.x - by.x, y: box.y + drawn.y - by.y };
}

/** The box grown about a point of its own, as the handle goes to `p`. */
function aboutPivot(from: Box, handle: Handle, p: Point, pivot: Point): Box {
  const [hx, hy] = handlePoint(from, handle);
  const grow = (size: number, by: number, near: boolean, far: boolean, at: number) => {
    if (!near && !far) return size;
    const reach = far ? 1 - at : at;
    return reach ? Math.max(0, size + (far ? by : -by) / reach) : size;
  };
  const w = grow(from.w, p.x - hx, handle.includes("w"), handle.includes("e"), pivot.x);
  const h = grow(from.h, p.y - hy, handle.includes("n"), handle.includes("s"), pivot.y);
  return {
    x: from.x + (from.w - w) * pivot.x,
    y: from.y + (from.h - h) * pivot.y,
    w,
    h,
  };
}

type State = { boxes: Record<string, ResizeBox>; draft: ResizeDraft | null };

/**
 * `createResize` for one box that can be turned, cross over itself, grow about a point, and land on
 * something, with the same rules for the pointer and the keys.
 */
function resizing<Shown>(options: ResizeOptions<Shown>, watched?: ReturnType<typeof watchPress>) {
  const { box: from, turn = 0, bounds } = options;
  const clampTo = (n: number, size: number | undefined) =>
    size === undefined ? n : Math.max(0, Math.min(size, n));
  let last: (Resized & Shown) | null = null;
  const toCanvas = options.toCanvas ?? ((x: number, y: number) => ({ x, y }));
  const start = watched?.at();
  const origin = start && toCanvas(start.x, start.y);
  let dragged: Handle = "se";

  const reach = (handle: Handle, by: Point, held: Held, key: boolean): Resized & Shown => {
    const [hx, hy] = handlePoint(from, handle);
    const free = { x: hx + by.x, y: hy + by.y };
    const { x, y, ...shown } = (!key && options.land?.(free, held, handle)) || free;
    let p = { x: clampTo(x, bounds?.width), y: clampTo(y, bounds?.height) };
    if (options.keepSides) {
      p = {
        x: handle.includes("w") ? Math.min(from.x + from.w - 1, p.x) : Math.max(from.x + 1, p.x),
        y: handle.includes("n") ? Math.min(from.y + from.h - 1, p.y) : Math.max(from.y + 1, p.y),
      };
    }
    const pivot = options.pivot?.(held);
    const drawing = !from.w && !from.h;
    if (drawing && held.shift && !key && !options.freeShape) {
      const side = Math.max(Math.abs(p.x - from.x), Math.abs(p.y - from.y));
      p = {
        x: from.x + Math.sign(p.x - from.x || 1) * side,
        y: from.y + Math.sign(p.y - from.y || 1) * side,
      };
    }
    const keep = !key && held.shift && !pivot && !options.freeShape;
    let box = pivot ? aboutPivot(from, handle, p, pivot) : resizeBox(from, handle, p.x, p.y, keep);
    if (options.max)
      box = {
        x: handle.includes("w") ? Math.max(box.x, box.x + box.w - options.max.width) : box.x,
        y: handle.includes("n") ? Math.max(box.y, box.y + box.h - options.max.height) : box.y,
        w: Math.min(options.max.width, box.w),
        h: Math.min(options.max.height, box.h),
      };
    box = keepFarSide(from, box, turn);
    const client = watched?.at() ?? { x: 0, y: 0 };
    box = options.fit?.(box, held, { client, key }) ?? box;
    return {
      ...(shown as Shown),
      box,
      handle,
      point: p,
      held,
      mirror: pivot ? { across: false, down: false } : crossed(from, handle, p.x, p.y),
    };
  };
  const landing = () => {
    const at = watched!.at();
    const to = toCanvas(at.x, at.y);
    const by =
      options.toLocal?.(at.x - start!.x, at.y - start!.y) ??
      turned({ x: to.x - origin!.x, y: to.y - origin!.y }, -turn);
    return (last = reach(dragged, by, watched!.held(), false));
  };

  const host = createHost<State>({ boxes: { [IT]: fromBox(from) }, draft: null });
  let ending = false;
  const resize = createResize(host.context, {
    boxes: (state) => state.boxes,
    draft: "draft",
    // It rounds a drop to its step, but what landed is already where it goes.
    step: () => (ending ? EXACT : (options.step ?? 1)),
    largeStep: () => (options.step ?? 1) * 10,
    min: () => ({ width: Math.min(1, from.w), height: Math.min(1, from.h) }),
    max: () => options.max,
    bounds: () => bounds && { left: 0, top: 0, right: bounds.width, bottom: bounds.height },
    snap: () => fromBox(landing().box),
    onDraftChange: (draft, { event }) => {
      if (draft) {
        watched!.begin();
        if (last) options.onStep(last);
        return;
      }
      const dropped = letGo(event) && !!last && !same(last.box, from);
      ending = dropped;
      watched!.finish({ canceled: !dropped, moved: true });
    },
    set: ({ [IT]: next }, { reason }) => {
      ending = false;
      if (reason !== "drag" || !last) last = byKey(toBox(next!));
      options.onResize(last, reason === "drag" ? "drag" : "key");
      return !!options.say;
    },
    message: () => options.say?.(last!.box) ?? "",
  });
  /** Takes a key's straight box through the same rules as a drag. */
  const byKey = (box: Box) => {
    const [ax, ay] = handlePoint(from, dragged);
    const [bx, by] = handlePoint(box, dragged);
    return reach(dragged, { x: bx - ax, y: by - ay }, NO_KEYS, true);
  };
  return {
    host,
    resize,
    use: (handle: Handle) => void (dragged = handle),
    again: () => {
      if (!host.get().draft || !last) return;
      const next = landing();
      host.set({ draft: { ...host.get().draft!, box: fromBox(next.box) } });
      options.onStep(next);
    },
  };
}

const NEW = "new";

function begin<Shown>(
  down: PointerEvent,
  options: ResizeOptions<Shown>,
  run: (it: ReturnType<typeof resizing<Shown>>) => void,
): Drag {
  const watched = watchPress(down, {
    onHeld: () => it.again(),
    onEnd: (end) => options.onEnd?.(end),
  });
  const it = resizing(options, watched);
  run(it);
  return {
    cancel: () => {
      it.host.release();
      watched.finish({ canceled: true, moved: false });
    },
  };
}

/** Drags a side or a corner from this press on. Escape puts it back. */
export const startResize = <Shown>(
  down: PointerEvent,
  el: HTMLElement,
  handle: Handle,
  options: ResizeOptions<Shown>,
) =>
  begin(down, options, (it) => {
    it.use(handle);
    it.resize.pointerdown(down, IT, handle, el);
  });

/** Draws a box out from a point. Shift keeps it square. */
export const startDraw = <Shown>(
  down: PointerEvent,
  el: HTMLElement,
  from: Point,
  options: Omit<ResizeOptions<Shown>, "box">,
) =>
  begin(down, { ...options, box: { ...from, w: 0, h: 0 } }, (it) =>
    it.resize.surfacePointerdown(down, NEW, from, el),
  );

/**
 * Moves a handle with the arrow keys, and Home, End, Page Up, and Page Down on a side. Returns
 * whether it took the key.
 */
export const resizeKey = <Shown>(
  e: KeyboardEvent,
  handle: ResizeHandle & Handle,
  options: Omit<ResizeOptions<Shown>, "onStep">,
) => {
  const it = resizing<Shown>({ ...options, onStep: () => {} });
  it.use(handle);
  return it.resize.keydown(e, IT, handle);
};

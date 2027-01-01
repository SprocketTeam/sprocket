import { createAutoScroll, createLasso, type LassoDraft } from "@ui-sdk/core";
import { boxesTouch, type Box } from "./canvas-box.ts";
import { createHost, watchPress, type Drag, type DragEnd } from "./canvas-host.ts";

export interface LassoStep {
  box: Box;
  /** What the selection would be. */
  keys: string[];
}

export interface LassoOptions {
  /** Your units for a point on screen. They have to stay put when the canvas scrolls. */
  toCanvas: (clientX: number, clientY: number) => { x: number; y: number };
  /** What the rectangle can touch, in your units. Read once, as the drag starts. */
  items: () => readonly { key: string; box: Box }[];
  /** Picks more for what's touched, like the rest of a group. */
  expand?: (key: string) => string[];
  /** Kept in the selection while Shift, Cmd, or Ctrl adds to it. */
  selected: readonly string[];
  /** What a drag near the edge of a scroller leaves uncovered on each side. */
  scroll?: (scroller: Element) => { top?: number; right?: number; bottom?: number; left?: number };
  onStep: (step: LassoStep) => void;
  onSelect: (keys: string[]) => void;
  onEnd?: (end: DragEnd) => void;
  say?: (count: number) => string;
}

type State = { lasso: LassoDraft | null };

/**
 * `createLasso` on a canvas: it touches shapes that aren't elements, keeps its corner when the
 * canvas scrolls or pans, and hits the same things at any zoom.
 */
export function startLasso(down: PointerEvent, surface: HTMLElement, options: LassoOptions): Drag {
  const adding = down.shiftKey || down.metaKey || down.ctrlKey;
  const base = adding ? options.selected : [];
  const from = options.toCanvas(down.clientX, down.clientY);
  let items: ReturnType<LassoOptions["items"]> | null = null;
  const watched = watchPress(down, { onEnd: (end) => options.onEnd?.(end) });
  const reach = (): LassoStep => {
    const at = watched.at();
    const to = options.toCanvas(at.x, at.y);
    const box = {
      x: Math.min(from.x, to.x),
      y: Math.min(from.y, to.y),
      w: Math.abs(to.x - from.x),
      h: Math.abs(to.y - from.y),
    };
    items ??= options.items();
    const hit = items.filter((item) => boxesTouch(item.box, box)).map((item) => item.key);
    return {
      box,
      keys: [...new Set([...base, ...hit.flatMap((key) => options.expand?.(key) ?? [key])])],
    };
  };
  const scroller =
    options.scroll &&
    createAutoScroll({
      edge: 32,
      speed: 12,
      inset: options.scroll,
      onScroll: () => host.set({ lasso: host.get().lasso && { ...host.get().lasso! } }),
    });
  const host = createHost<State>({ lasso: null }, ({ lasso }) => {
    if (!lasso) {
      scroller?.stop();
      // A drop asks for its selection right after this, in the same event.
      if (host.get().lasso) queueMicrotask(() => watched.finish({ canceled: true, moved: true }));
      return { lasso: null };
    }
    watched.begin();
    scroller?.update(watched.at().x, watched.at().y);
    const step = reach();
    options.onStep(step);
    return { lasso: { ...lasso, keys: step.keys } };
  });
  const lasso = createLasso<State>(host.context, {
    slot: "item",
    draft: "lasso",
    selected: () => [],
    set: (keys) => {
      watched.finish({ canceled: false, moved: true });
      options.onSelect(keys);
      return true;
    },
    message: options.say,
  });
  lasso.pointerdown(down, surface);
  return {
    cancel: () => {
      host.release();
      watched.finish({ canceled: true, moved: false });
    },
  };
}

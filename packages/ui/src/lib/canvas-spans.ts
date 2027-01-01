import { createSpans, type Span, type SpansDraft } from "@ui-sdk/core";
import { createHost, watchPress, type Drag, type DragEnd, type Held } from "./canvas-host.ts";

/** Something on a track, from `start` to `end`. A key or an event starts and ends at once. */
export interface CanvasSpan {
  id: string;
  start: number;
  end: number;
}

export interface SpanStep {
  /** The pressed span as it is now. */
  start: number;
  end: number;
  /** How far a move has taken it, and everything that goes with it. */
  by: number;
  /** The value that landed on one of the targets, if it did. */
  hit?: number;
}

export interface SpanOptions {
  span: CanvasSpan;
  /** The element that values are measured along, and what its two ends are. */
  track: HTMLElement;
  range: () => { min: number; max: number };
  /** Where a dragged value goes, like the nearest step or another span. */
  land?: (value: number, held: Held) => { value: number; hit?: number };
  /** How far the span can reach, and the shortest it can be. */
  limits?: { min?: number; max?: number; size?: number };
  /** What a drag near the edge of a scroller leaves uncovered on each side. */
  scroll?: (scroller: Element) => { top?: number; right?: number; bottom?: number; left?: number };
  onStep: (step: SpanStep) => void;
  onDrop: (step: SpanStep) => void;
  onEnd?: (end: DragEnd) => void;
  /** What screen readers hear once it's dropped. */
  say?: () => string;
}

type State = { spans: Span[]; draft: SpansDraft<Span> | null };

const TRACK = "track";

/**
 * `createSpans` for spans that move together: it follows the pressed one, along a track that
 * scrolls, and says how far it went. Press an element marked `data-span-edge` to pull that end.
 */
export function startSpan(down: PointerEvent, el: HTMLElement, options: SpanOptions): Drag {
  const { span, limits = {} } = options;
  const { min = -Infinity, max = Infinity, size = 0 } = limits;
  const from: Span = { ...span, track: TRACK };
  let raw: Span | null = null;
  let last: SpanStep | null = null;
  const land = (value: number) => options.land?.(value, watched.held()) ?? { value };
  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
  const landed = (to: Span, edge: "start" | "end" | null): SpanStep => {
    const free = edge === "end" ? to.end : to.start;
    const { value, hit } = land(free);
    let { start, end } = from;
    if (edge === "start") start = clamp(value, min, end - size);
    else if (edge === "end") end = clamp(value, start + size, max);
    else {
      start = clamp(value, min, max - (end - start));
      end = start + (from.end - from.start);
    }
    const at = edge === "end" ? end : start;
    return { start, end, by: start - from.start, ...(hit === at && { hit }) };
  };
  const edge = (
    (down.target as Element | null)?.closest?.("[data-span-edge]") as HTMLElement | null
  )?.dataset.spanEdge as "start" | "end" | undefined;
  const show = () => {
    if (!raw) return;
    last = landed(raw, edge ?? null);
    options.onStep(last);
  };
  const watched = watchPress(down, {
    onHeld: show,
    onEnd: (end) => options.onEnd?.(end),
  });
  const host = createHost<State>({ spans: [from], draft: null }, (patch) => {
    if (!("draft" in patch)) return patch;
    const next = patch.draft?.spans.find((s) => s.id === from.id);
    if (next) {
      watched.begin();
      if (next !== from) {
        raw = next;
        show();
      }
    } else if (host.get().draft) watched.finish({ canceled: true, moved: true });
    return patch;
  });
  const spans = createSpans<State>(host.context, {
    key: "spans",
    draft: "draft",
    axis: "x",
    min: () => options.range().min,
    max: () => options.range().max,
    // `land` decides where a value goes.
    step: () => 0,
    createAutoScroll: options.scroll ? { edge: 32, speed: 12, inset: options.scroll } : false,
    set: (value) => {
      // Its own list has to change, or it waits for one that does.
      host.set({ spans: value });
      if (!last || (last.start === from.start && last.end === from.end)) return false;
      watched.finish({ canceled: false, moved: true });
      options.onDrop(last);
      return !!options.say;
    },
    message: ({ type }) => (type === "cancel" ? "" : (options.say?.() ?? "")),
  });
  spans.bindTrack(options.track, TRACK);
  spans.bindSpan(el, from.id);
  spans.spanPointerdown(down, from.id);
  return {
    cancel: () => {
      host.release();
      watched.finish({ canceled: true, moved: false });
    },
  };
}

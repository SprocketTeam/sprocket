import { bindDrag, createAutoScroll, dragThreshold } from "@ui-sdk/core";
import { heldOf, watchPress, type Drag, type DragEnd, type Held } from "./canvas-host.ts";

export interface DragPoint extends Held {
  x: number;
  y: number;
  event: PointerEvent;
}

export interface FollowOptions {
  /** Moves from the press on, without waiting for the pointer to travel. */
  now?: boolean;
  /** Scrolls what's under the pointer near its edges; a number of pixels covered on each side. */
  scroll?: (scroller: Element) => { top?: number; right?: number; bottom?: number; left?: number };
  onMove: (at: DragPoint) => void;
  onEnd?: (end: DragEnd) => void;
}

/**
 * Follows a press that isn't a move, a resize, or a lasso, like a brush stroke or a turn: at most
 * one step a frame, in whichever window the press is in, and one when a key like Shift changes.
 */
export function startFollow(down: PointerEvent, el: HTMLElement, options: FollowOptions): Drag {
  let at: DragPoint = {
    x: down.clientX,
    y: down.clientY,
    ...heldOf(down),
    event: down,
  };
  let moved = false;
  let over = false;
  const scroll =
    options.scroll &&
    createAutoScroll({
      edge: 32,
      speed: 12,
      inset: options.scroll,
      onScroll: () => options.onMove(at),
    });
  const finish = (canceled: boolean) => {
    if (over) return;
    over = true;
    scroll?.stop();
    watched.finish({ canceled, moved });
    options.onEnd?.({ canceled, moved });
  };
  const watched = watchPress(down, {
    onHeld: () => options.onMove((at = { ...at, ...watched.held() })),
    onEnd: () => {},
  });
  const release = bindDrag(el, down, {
    threshold: options.now ? 0 : dragThreshold,
    cancelOnEscape: true,
    onMove: ({ x, y, event }) => {
      moved = true;
      watched.begin();
      at = { x, y, ...heldOf(event), event };
      scroll?.update(x, y);
      options.onMove(at);
    },
    onEnd: (_, canceled) => finish(canceled),
  });
  return {
    cancel: () => {
      release();
      finish(true);
    },
  };
}

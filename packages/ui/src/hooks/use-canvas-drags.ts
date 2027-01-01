import * as React from "react";
import { startFollow, type FollowOptions } from "../lib/canvas-follow.ts";
import type { Drag, DragEnd } from "../lib/canvas-host.ts";
import { startLasso, type LassoOptions } from "../lib/canvas-lasso.ts";
import { startMove, type MoveOptions } from "../lib/canvas-move.ts";
import { startDraw, startResize, type Point, type ResizeOptions } from "../lib/canvas-resize.ts";
import { startSpan, type SpanOptions } from "../lib/canvas-spans.ts";
import type { Handle } from "../lib/canvas-box.ts";

type Press = Pick<React.PointerEvent<HTMLElement | SVGElement>, "nativeEvent" | "currentTarget">;

/**
 * The drags of one canvas: one at a time, canceled when the canvas closes. Each starts from a press
 * with what it needs as it is then, so nothing has to follow the renders in between.
 */
export function useCanvasDrags() {
  const [drags] = React.useState(createDrags);
  React.useEffect(() => () => drags.cancel(), [drags]);
  return drags;
}

export function createDrags() {
  let running: Drag | null = null;
  const run = <Options extends { onEnd?: (end: DragEnd) => void }>(
    options: Options,
    start: (options: Options) => Drag,
  ) => {
    running?.cancel();
    let over = false;
    let drag: Drag | null = null;
    drag = start({
      ...options,
      onEnd: (end: DragEnd) => {
        over = true;
        if (running === drag) running = null;
        options.onEnd?.(end);
      },
    });
    // A press the behavior didn't take, like a second finger's, may already be over.
    running = over ? null : drag;
  };
  const from = (e: Press) => [e.nativeEvent, e.currentTarget as HTMLElement] as const;
  return {
    follow: (e: Press, options: FollowOptions) => run(options, (o) => startFollow(...from(e), o)),
    move: <Shown>(e: Press, options: MoveOptions<Shown>) =>
      run(options, (o) => startMove(...from(e), o)),
    resize: <Shown>(e: Press, handle: Handle, options: ResizeOptions<Shown>) =>
      run(options, (o) => startResize(...from(e), handle, o)),
    draw: <Shown>(e: Press, at: Point, options: Omit<ResizeOptions<Shown>, "box">) =>
      run(options, (o) => startDraw(...from(e), at, o)),
    lasso: (e: Press, options: LassoOptions) => run(options, (o) => startLasso(...from(e), o)),
    /** `el` is the pressed span, or the handle at its end. */
    span: (e: Press, el: HTMLElement, options: SpanOptions) =>
      run(options, (o) => startSpan(e.nativeEvent, el, o)),
    isDragging: () => !!running,
    /** Ends the drag as Escape does, as when a second finger turns it into a pinch. */
    cancel: () => running?.cancel(),
  };
}

export type CanvasDrags = ReturnType<typeof createDrags>;

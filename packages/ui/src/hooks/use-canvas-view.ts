import * as React from "react";
import {
  createCanvasView,
  type CanvasView,
  type CanvasViewOptions,
  type PictureSize,
  type Viewport,
} from "../lib/canvas-view.ts";

export function useCanvasView(size: PictureSize | null, options?: CanvasViewOptions) {
  const [view] = React.useState(() => createCanvasView(size, options));
  return view;
}

/** Something about the view that renders only when it changes, like whether pixels are big enough for a grid. */
export const useView = <T extends string | number | boolean>(
  view: CanvasView,
  read: (viewport: Viewport) => T,
) =>
  React.useSyncExternalStore(
    view.subscribe,
    () => read(view.get()),
    () => read(view.get()),
  );

/** Two fingers anywhere on the canvas pan and pinch it, whatever the first one had begun. */
export function useCanvasPinch(view: CanvasView, onPinch?: () => void) {
  const touches = React.useRef(new Map<number, PointerEvent>());
  const pinching = React.useRef(false);
  const release = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId);
    if (!touches.current.size) pinching.current = false;
  };
  return {
    /** Returns whether the press is part of a pinch, and stops it there. */
    press: (e: React.PointerEvent) => {
      if (e.pointerType !== "touch") return false;
      touches.current.set(e.pointerId, e.nativeEvent);
      if (touches.current.size === 2) {
        onPinch?.();
        pinching.current = true;
        for (const event of touches.current.values()) view.pointerdown(event);
      }
      if (pinching.current) e.stopPropagation();
      return pinching.current;
    },
    handlers: {
      onPointerMoveCapture: (e: React.PointerEvent) => {
        if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, e.nativeEvent);
      },
      onPointerUpCapture: release,
      onPointerCancelCapture: release,
    },
  };
}

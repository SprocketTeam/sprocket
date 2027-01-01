import * as React from "react";
import { useCanvasDrags } from "./use-canvas-drags.ts";

const EDGE = 8;

/** Lets a dialog be dragged by its empty space and title, and keeps it inside the window. */
export function useDialogMove(on: boolean) {
  const drags = useCanvasDrags();
  const [at, setAt] = React.useState({ x: 0, y: 0 });
  if (!on) return {};
  return {
    style: { marginLeft: at.x, marginTop: at.y },
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      const pressed = e.target as HTMLElement;
      if (e.button !== 0 || pressed.closest("button, a, input, textarea, .select-text")) return;
      const box = e.currentTarget.getBoundingClientRect();
      const page = e.currentTarget.ownerDocument.documentElement;
      const kept = (by: number, from: number, to: number, size: number) =>
        Math.max(EDGE - from, Math.min(size - EDGE - to, by));
      const place = ({ dx, dy }: { dx: number; dy: number }) =>
        setAt({ x: at.x + dx, y: at.y + dy });
      drags.move(e, {
        freeAxis: true,
        land: ({ dx, dy }) => ({
          dx: kept(dx, box.left, box.right, page.clientWidth),
          dy: kept(dy, box.top, box.bottom, page.clientHeight),
        }),
        onStep: place,
        onMove: place,
        onEnd: ({ canceled }) => canceled && setAt(at),
      });
    },
  };
}

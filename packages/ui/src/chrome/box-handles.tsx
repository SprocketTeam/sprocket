import type * as React from "react";
import { useView } from "../hooks/use-canvas-view.ts";
import {
  CURSORS,
  HANDLE_NAMES,
  handlePoint,
  HANDLES,
  type Box,
  type Handle,
} from "../lib/canvas-box.ts";
import { px, type CanvasView } from "../lib/canvas-view.ts";

/** A side shorter than this, in screen pixels, has no handle in its middle. */
const ROOM = 28;

/** A box's eight handles in a CanvasFrame: dragged, or moved with the arrow keys. */
function BoxHandles({
  view,
  box,
  onPress,
  onKey,
}: {
  view: CanvasView;
  box: Box;
  onPress: (handle: Handle, e: React.PointerEvent<HTMLElement>) => void;
  /** Takes a key on a handle, with `resizeKey`. Returns whether it used it. */
  onKey: (handle: Handle, e: KeyboardEvent) => boolean;
}) {
  const wide = useView(view, (v) => box.w * v.zoom >= ROOM);
  const tall = useView(view, (v) => box.h * v.zoom >= ROOM);
  return HANDLES.map((h) => {
    if (h.length === 1 && (h === "n" || h === "s" ? !wide : !tall)) return null;
    const [x, y] = handlePoint(box, h);
    // Beside a small box instead of on it, so the box can still be pressed.
    const out = (near: string, far: string, room: boolean) =>
      room ? 0 : h.includes(near) ? -5 : h.includes(far) ? 5 : 0;
    return (
      <button
        key={h}
        type="button"
        aria-label={`Resize ${HANDLE_NAMES[h]}`}
        data-slot="box-handle"
        data-resize-handle={h}
        className="absolute z-10 size-2 -translate-1/2 touch-none rounded-[1px] border border-info bg-white outline-none after:absolute after:-inset-1.5 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-3 pointer-coarse:after:-inset-3"
        style={{
          left: px(x),
          top: px(y),
          marginLeft: out("w", "e", wide),
          marginTop: out("n", "s", tall),
          cursor: CURSORS[h],
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          onPress(h, e);
        }}
        onKeyDown={(e) => {
          if (!onKey(h, e.nativeEvent)) return;
          e.preventDefault();
          e.stopPropagation();
        }}
      />
    );
  });
}

export { BoxHandles };

import { useEffect, useRef, useState, type RefObject } from "react";
import { nodeUnder } from "./clickThrough.ts";
import { pickingNode, showPicked } from "./pickNode.ts";

interface Over {
  name: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

const same = (a: Over | null, b: Over | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.name === b.name &&
    a.left === b.left &&
    a.top === b.top &&
    a.width === b.width &&
    a.height === b.height);

/** Lies over the Game view while picking a node, so the game never gets the pointer. */
export function PickNodeLayer({ stage }: { stage: RefObject<HTMLElement | null> }) {
  const layer = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const [over, setOver] = useState<Over | null>(null);

  // Looked up each frame, because the game moves its nodes under a still pointer.
  useEffect(() => {
    const el = layer.current;
    const view = el?.ownerDocument.defaultView;
    if (!el || !view) return;
    const find = (): Over | null => {
      const at = pointer.current;
      const hit = at && stage.current && nodeUnder(stage.current, at.x, at.y);
      if (!hit) return null;
      const box = hit.el.getBoundingClientRect();
      const from = el.getBoundingClientRect();
      return {
        name: hit.name,
        left: box.left - from.left,
        top: box.top - from.top,
        width: box.width,
        height: box.height,
      };
    };
    let frame = view.requestAnimationFrame(function look() {
      const next = find();
      setOver((old) => (same(old, next) ? old : next));
      frame = view.requestAnimationFrame(look);
    });
    return () => view.cancelAnimationFrame(frame);
  }, [stage]);

  // First on the window, so Escape stops picking and the game doesn't hear it.
  useEffect(() => {
    const windows = new Set([window, layer.current?.ownerDocument.defaultView ?? window]);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      pickingNode.set(false);
    };
    for (const w of windows) w.addEventListener("keydown", key, true);
    return () => {
      for (const w of windows) w.removeEventListener("keydown", key, true);
    };
  }, []);

  return (
    <div
      ref={layer}
      role="presentation"
      className="absolute inset-0 z-30 cursor-crosshair touch-none overflow-hidden"
      onPointerMove={(e) => {
        pointer.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerLeave={() => {
        pointer.current = null;
      }}
      // The game keeps the focus it had.
      onMouseDown={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        const hit = stage.current && nodeUnder(stage.current, e.clientX, e.clientY);
        if (hit) showPicked(hit.id);
      }}
    >
      {over && (
        <div
          className="pointer-events-none absolute rounded-[2px] border-2 border-info bg-info/15"
          style={{ left: over.left, top: over.top, width: over.width, height: over.height }}
        >
          <span className="absolute top-full left-0 mt-1 rounded-md bg-tooltip px-1.5 py-0.5 text-xs whitespace-nowrap text-tooltip-fg shadow-md">
            {over.name}
          </span>
        </div>
      )}
    </div>
  );
}

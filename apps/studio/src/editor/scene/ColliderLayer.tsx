import { CURSORS, handlePoint, HANDLES, type Box, type Handle } from "@sprocket/ui/lib/canvas-box";
import { cn } from "@sprocket/ui/lib/utils";
import { useContext, useEffect, useId, useState } from "react";
import {
  bodyBox,
  colliderBox,
  colliderOutline,
  formatPoint,
  polygonPoints,
  type Point,
} from "../../project/collider.ts";
import type { PropValue, SceneNode } from "../../project/model.ts";
import { store, useStudio } from "../../project/store.ts";
import { colliderEditing } from "./colliderLayer.ts";
import { useOverlay } from "./sceneViews.ts";
import { gripped, sceneDrags } from "./sceneDrags.ts";
import { parentSpace } from "./space.ts";
import { coord, gizmoScale, tidy } from "./viewMath.ts";
import { parentScale, ViewZoom } from "./viewZoom.ts";

type Props = Record<string, PropValue>;

const HANDLE =
  "pointer-events-auto absolute size-2 -translate-1/2 border border-white bg-success brightness-110 hover:brightness-125 data-active:brightness-150";

// A distance on screen in the node's own space, with its rotation and scale undone.
function ownSpace(grip: HTMLElement, p: Props) {
  const toParent = parentSpace(grip.closest<HTMLElement>("[data-node]")!);
  const sx = Number(p.scaleX ?? 1) || 1;
  const sy = Number(p.scaleY ?? 1) || 1;
  const r = (-(Number(p.rotation) || 0) * Math.PI) / 180;
  return (dx: number, dy: number) => {
    const d = toParent(dx, dy);
    return {
      x: (d.x * Math.cos(r) - d.y * Math.sin(r)) / sx,
      y: (d.x * Math.sin(r) + d.y * Math.cos(r)) / sy,
    };
  };
}

// Keeps `to` on a straight line from `from`: across, up and down, or at 45°.
function straighten(from: Point, to: Point): Point {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const ux = Math.round(Math.cos(angle));
  const uy = Math.round(Math.sin(angle));
  const along = (dx * ux + dy * uy) / (ux * ux + uy * uy);
  return [from[0] + along * ux, from[1] + along * uy];
}

/**
 * A node's collider in its own space: a dashed outline while it's selected in the editor, the area
 * that takes presses while running, and handles while its shape is being edited.
 */
export function ColliderLayer({
  node,
  p,
  editing,
  selected,
  onPress,
  part,
}: {
  node: SceneNode;
  p: Props;
  /** In the editor, not running. */
  editing: boolean;
  selected: boolean;
  onPress?: (e: React.PointerEvent) => void;
  /** Drawn in layer passes: the body's pass draws the outline, the handles pass the shape handles. */
  part?: "body" | "handles";
}) {
  const editId = colliderEditing.useValue();
  const shown = useOverlay("colliders");
  const clip = `collider-${useId().replace(/[^\w-]/g, "")}`;
  const shaping = editing && selected && editId === node.id;
  const owner = part !== "body";
  const [draft, setDraft] = useState<Props | null>(null);
  // Handles stay the same size on screen, whatever the zoom and the scales they're drawn in.
  const zoom = useContext(ViewZoom);
  const parents = useStudio(() => parentScale(node.id));
  const unscaled = {
    scale: gizmoScale(
      zoom,
      parents * (Math.max(Math.abs(Number(p.scaleX ?? 1)), Math.abs(Number(p.scaleY ?? 1))) || 1),
    ),
  };

  useEffect(() => {
    if (!shaping || !owner) return;
    const key = (k: KeyboardEvent) => {
      // Escape in a drag only puts the shape back.
      if (k.key !== "Escape" || sceneDrags.isDragging()) return;
      k.stopPropagation();
      colliderEditing.set(null);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [shaping, owner]);

  useEffect(() => {
    if (owner && editId === node.id && !selected) colliderEditing.set(null);
  }, [owner, editId, node.id, selected]);

  if (editing && (!selected || (!shaping && !shown))) return null;
  // While shaping, the handles pass draws the outline too, so it follows the drag over every layer.
  if (shaping ? part === "body" : part === "handles") return null;
  const q = draft ? { ...p, ...draft } : p;
  const outline = colliderOutline(node, q);
  const drawn = outline.map(([x, y]) => `${x},${y}`).join(" ");
  const box = colliderBox(node, q);
  const body = bodyBox(node, q);
  const whole = { x: box.cx - box.w / 2, y: box.cy - box.h / 2, w: box.w, h: box.h };
  const polygon = String(q["collider.shape"]) === "polygon";
  const points = polygon ? polygonPoints(node, q) : [];

  const save = (changes: Props | null) => {
    setDraft(null);
    if (changes) store.setProps(node.id, changes);
  };

  /** Lights the handle, follows its press, and hands `run` what it needs to. */
  const grab = (
    e: React.PointerEvent,
    run: (
      press: { nativeEvent: PointerEvent; currentTarget: HTMLElement },
      toOwn: ReturnType<typeof ownSpace>,
      letGo: () => void,
    ) => void,
  ) =>
    gripped(e, () => {
      const grip = e.currentTarget as HTMLElement;
      grip.dataset.active = "";
      run({ nativeEvent: e.nativeEvent, currentTarget: grip }, ownSpace(grip, p), () => {
        delete grip.dataset.active;
        setDraft(null);
      });
    });

  const resize = (handle: Handle) => (e: React.PointerEvent) =>
    grab(e, (press, toOwn, onEnd) => {
      const changes = ({ x, y, w, h }: Box): Props => ({
        "collider.width": w,
        "collider.height": h,
        "collider.x": tidy(x + w / 2 - body.cx),
        "collider.y": tidy(y + h / 2 - body.cy),
      });
      sceneDrags.resize(press, handle, {
        box: whole,
        toLocal: toOwn,
        keepSides: true,
        // Alt resizes around the middle; Shift keeps whole numbers.
        freeShape: true,
        pivot: ({ alt }) => (alt ? { x: 0.5, y: 0.5 } : undefined),
        fit: (next, { shift }) => {
          const w = Math.max(1, coord(next.w, shift));
          const h = Math.max(1, coord(next.h, shift));
          const cx = body.cx + coord(next.x + next.w / 2 - body.cx, shift);
          const cy = body.cy + coord(next.y + next.h / 2 - body.cy, shift);
          return { x: cx - w / 2, y: cy - h / 2, w, h };
        },
        onStep: (next) => setDraft(changes(next.box)),
        onResize: (next) => save(changes(next.box)),
        onEnd,
      });
    });

  const shift = (e: React.PointerEvent) =>
    grab(e, (press, toOwn, onEnd) => {
      const start = { x: box.cx - body.cx, y: box.cy - body.cy };
      const from = { x: e.clientX, y: e.clientY };
      const changes = ({ dx, dy }: { dx: number; dy: number }): Props => ({
        "collider.x": tidy(start.x + dx),
        "collider.y": tidy(start.y + dy),
      });
      sceneDrags.move(press, {
        toCanvas: (x, y) => toOwn(x - from.x, y - from.y),
        land: ({ dx, dy }, { alt }) => ({
          dx: coord(start.x + dx, alt) - start.x,
          dy: coord(start.y + dy, alt) - start.y,
        }),
        onStep: (step) => setDraft(changes(step)),
        onMove: (step) => save(changes(step)),
        onEnd,
      });
    });

  // Shift keeps the line from the point before straight; Alt keeps whole numbers. A point just
  // `added` stays without a drag.
  const movePoint = (from: Point[], index: number, added?: boolean) => (e: React.PointerEvent) =>
    grab(e, (press, toOwn, letGo) => {
      const start = from[index]!;
      const before = from[(index - 1 + from.length) % from.length]!;
      const down = { x: e.clientX, y: e.clientY };
      const changes = ({ dx, dy }: { dx: number; dy: number }): Props => ({
        "collider.points": from
          .map((pt, i): Point => (i === index ? [tidy(start[0] + dx), tidy(start[1] + dy)] : pt))
          .map(formatPoint),
      });
      sceneDrags.move(press, {
        toCanvas: (x, y) => toOwn(x - down.x, y - down.y),
        freeAxis: true,
        land: ({ dx, dy }, { shift: straight, alt }) => {
          const free: Point = [start[0] + dx, start[1] + dy];
          const [x, y] = straight ? straighten(before, free) : free;
          return { dx: coord(x, alt) - start[0], dy: coord(y, alt) - start[1] };
        },
        onStep: (step) => setDraft(changes(step)),
        onMove: (step) => save(changes(step)),
        onEnd: ({ canceled, moved }) => {
          letGo();
          if (added && !canceled && !moved) save(changes({ dx: 0, dy: 0 }));
        },
      });
    });

  const addPoint = (index: number) => (e: React.PointerEvent) => {
    const a = points[index]!;
    const b = points[(index + 1) % points.length]!;
    const next = [...points];
    next.splice(index + 1, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    setDraft({ "collider.points": next.map(formatPoint) });
    movePoint(next, index + 1, true)(e);
  };

  const removePoint = (index: number) => {
    if (points.length <= 3) return;
    store.setProp(
      node.id,
      "collider.points",
      points.filter((_, i) => i !== index).map(formatPoint),
    );
  };

  const at = ([x, y]: Point): React.CSSProperties => ({ left: x, top: y, ...unscaled });

  return (
    <>
      <svg
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 overflow-visible"
        width={1}
        height={1}
      >
        {editing && (
          <>
            <defs>
              <clipPath id={clip}>
                <polygon points={drawn} />
              </clipPath>
            </defs>
            {/* The wide band is clipped to the inside, so only the 1px line marks the real edge. */}
            <polygon
              points={drawn}
              clipPath={`url(#${clip})`}
              className="fill-success/10 stroke-success/25"
              strokeWidth={6}
              vectorEffect="non-scaling-stroke"
            />
          </>
        )}
        <polygon
          points={drawn}
          onPointerDown={editing ? undefined : onPress}
          className={editing ? "fill-none stroke-success" : "fill-transparent"}
          style={{ pointerEvents: editing ? "none" : "fill" }}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {shaping && (
        <span className="pointer-events-none absolute top-0 left-0 z-10">
          <span
            onPointerDown={shift}
            className={cn(HANDLE, "cursor-move rounded-full bg-background")}
            style={at([box.cx, box.cy])}
          />
          {polygon
            ? points.flatMap((pt, i) => {
                const next = points[(i + 1) % points.length]!;
                const mid: Point = [(pt[0] + next[0]) / 2, (pt[1] + next[1]) / 2];
                return [
                  <span
                    key={`p${i}`}
                    onPointerDown={movePoint(points, i)}
                    onDoubleClick={() => removePoint(i)}
                    className={cn(HANDLE, "cursor-grab rounded-[2px]")}
                    style={at([box.cx + pt[0], box.cy + pt[1]])}
                  />,
                  <span
                    key={`m${i}`}
                    onPointerDown={addPoint(i)}
                    className={cn(
                      HANDLE,
                      "size-1.5 cursor-copy rounded-full bg-background opacity-80",
                    )}
                    style={at([box.cx + mid[0], box.cy + mid[1]])}
                  />,
                ];
              })
            : HANDLES.map((handle) => (
                <span
                  key={handle}
                  onPointerDown={resize(handle)}
                  className={cn(HANDLE, "rounded-[2px]")}
                  style={{ ...at(handlePoint(whole, handle)), cursor: CURSORS[handle] }}
                />
              ))}
        </span>
      )}
    </>
  );
}

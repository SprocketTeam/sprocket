import { RiCameraLine } from "@remixicon/react";
import { CURSORS, handlePoint, HANDLES, type Box, type Handle } from "@sprocket/ui/lib/canvas-box";
import { useId, useState } from "react";
import {
  PROJECT_SETTINGS,
  settingsOf,
  type PropValue,
  type SceneNode,
} from "../../../project/model.ts";
import { store, useStudio } from "../../../project/store.ts";
import { editState } from "../../../project/editState.ts";
import { gripped, sceneDrags } from "../sceneDrags.ts";
import { parentSpace } from "../space.ts";
import { clampAxis, LIMIT_PROPS, limitsOf, parentOffset, type Limits } from "../camera.ts";
import { wrapperOf } from "./playDrag.ts";
import { useUnzoom } from "./unzoom.ts";

// The camera's grip; its view and limits draw apart, in world pixels (CameraOverlay).
export function CameraMark({ id, scale }: { id: string; scale: number }) {
  const unzoom = useUnzoom(id, scale);
  return (
    <span className="relative block size-5" style={{ scale: unzoom }}>
      <RiCameraLine className="relative size-5 rounded-sm bg-background/80 p-0.5 text-info" />
    </span>
  );
}

const LIMIT_HANDLE =
  "pointer-events-auto absolute size-2 -translate-1/2 rounded-[2px] border border-white bg-info brightness-110 hover:brightness-125 data-active:brightness-150";

const LIMIT_OF = { n: "top", e: "right", s: "bottom", w: "left" } as const;
const sidesOf = (handle: Handle) =>
  handle.split("").map((side) => LIMIT_OF[side as keyof typeof LIMIT_OF]);

// Around the camera's spot, in world pixels: in blue, the whole view at the camera (dashed) and
// the limits it stays inside, a container whose handles set them; in gray, what the game shows
// once the limits stop the view. Each edge is a 1px line right on it; any band sits inside.
export function CameraOverlay({
  node,
  p,
  selected,
}: {
  node: SceneNode;
  p: Record<string, PropValue>;
  selected: boolean;
}) {
  const settings = useStudio((s) => s.project.settings);
  const { width, height } = settingsOf(PROJECT_SETTINGS, settings);
  const offset = useStudio((s) => {
    const o = parentOffset(editState(s), node.id);
    return `${o.x},${o.y}`;
  });
  const unzoom = useUnzoom(node.id);
  const clip = `limits-${useId().replace(/[^\w-]/g, "")}`;
  const [draft, setDraft] = useState<Limits | null>(null);
  const [ox = 0, oy = 0] = offset.split(",").map(Number);
  const at = { x: ox + (Number(p.x) || 0), y: oy + (Number(p.y) || 0) };
  const zoom = Math.max(0.1, Number(p.zoom) || 1);
  const hw = Number(width) / zoom / 2;
  const hh = Number(height) / zoom / 2;
  const limits = draft ?? limitsOf(p);
  const set = Object.values(limits).some((v) => v !== undefined);
  const view = { left: at.x - hw, top: at.y - hh, right: at.x + hw, bottom: at.y + hh };
  const box = {
    left: limits.left ?? view.left,
    top: limits.top ?? view.top,
    right: limits.right ?? view.right,
    bottom: limits.bottom ?? view.bottom,
  };
  const seen = {
    x: clampAxis(at.x, hw, limits.left, limits.right),
    y: clampAxis(at.y, hh, limits.top, limits.bottom),
  };
  const clamped = Math.abs(seen.x - at.x) > 0.01 || Math.abs(seen.y - at.y) > 0.01;
  const X = (x: number) => x - at.x;
  const Y = (y: number) => y - at.y;
  const rect = (r: { left: number; top: number; right: number; bottom: number }) => ({
    x: X(Math.min(r.left, r.right)),
    y: Y(Math.min(r.top, r.bottom)),
    width: Math.abs(r.right - r.left),
    height: Math.abs(r.bottom - r.top),
  });
  // The view turns around its middle, after the camera's offset moves it.
  const turned = (middle: { x: number; y: number }) =>
    `translate(${Number(p.offsetX) || 0} ${Number(p.offsetY) || 0}) rotate(${Number(p.rotation) || 0} ${X(middle.x)} ${Y(middle.y)})`;
  const edges = [
    ["top", box.left, box.top, box.right, box.top],
    ["right", box.right, box.top, box.right, box.bottom],
    ["bottom", box.left, box.bottom, box.right, box.bottom],
    ["left", box.left, box.top, box.left, box.bottom],
  ] as const;

  const whole = {
    x: Math.min(box.left, box.right),
    y: Math.min(box.top, box.bottom),
    w: Math.abs(box.right - box.left),
    h: Math.abs(box.bottom - box.top),
  };
  const drag = (handle: Handle) => (e: React.PointerEvent) =>
    gripped(e, () => {
      const grip = e.currentTarget as HTMLElement;
      grip.dataset.active = "";
      const base = limitsOf(p);
      const sides = sidesOf(handle);
      // Only the dragged sides become limits.
      const limited = ({ x, y, w, h }: Box): Limits => {
        const all = { left: x, top: y, right: x + w, bottom: y + h };
        return {
          ...base,
          ...Object.fromEntries(sides.map((side) => [side, Math.round(all[side])])),
        };
      };
      sceneDrags.resize({ nativeEvent: e.nativeEvent, currentTarget: grip }, handle, {
        box: whole,
        toLocal: parentSpace(wrapperOf(e)),
        keepSides: true,
        freeShape: true,
        onStep: (next) => setDraft(limited(next.box)),
        onResize: (next) => {
          const done = limited(next.box);
          store.setProps(
            node.id,
            Object.fromEntries(sides.map((side) => [LIMIT_PROPS[side], done[side] ?? ""])),
          );
        },
        onEnd: () => {
          delete grip.dataset.active;
          setDraft(null);
        },
      });
    });

  // Double-clicking a handle takes its limits off again.
  const clear = (handle: Handle) =>
    store.setProps(
      node.id,
      Object.fromEntries(sidesOf(handle).map((side) => [LIMIT_PROPS[side], ""])),
    );

  return (
    <>
      <svg
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 z-10 overflow-visible"
        width={1}
        height={1}
      >
        {set && (
          <>
            <defs>
              <clipPath id={clip}>
                <rect {...rect(box)} />
              </clipPath>
            </defs>
            <rect {...rect(box)} className="fill-info/5" />
            {edges.map(
              ([side, x1, y1, x2, y2]) =>
                limits[side] !== undefined && (
                  <line
                    key={`band-${side}`}
                    x1={X(x1)}
                    y1={Y(y1)}
                    x2={X(x2)}
                    y2={Y(y2)}
                    clipPath={`url(#${clip})`}
                    className="stroke-info/25"
                    strokeWidth={6}
                    vectorEffect="non-scaling-stroke"
                  />
                ),
            )}
          </>
        )}
        {clamped && (
          <rect
            transform={turned(seen)}
            {...rect({
              left: seen.x - hw,
              top: seen.y - hh,
              right: seen.x + hw,
              bottom: seen.y + hh,
            })}
            className="fill-muted-fg/10 stroke-muted-fg"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        )}
        <rect
          transform={turned(at)}
          {...rect(view)}
          className="fill-none stroke-info"
          strokeWidth={1}
          strokeDasharray="4 3"
          vectorEffect="non-scaling-stroke"
        />
        {(set || selected) &&
          edges.map(
            ([side, x1, y1, x2, y2]) =>
              (limits[side] !== undefined || selected) && (
                <line
                  key={side}
                  x1={X(x1)}
                  y1={Y(y1)}
                  x2={X(x2)}
                  y2={Y(y2)}
                  className={limits[side] !== undefined ? "stroke-info" : "stroke-info/40"}
                  strokeWidth={1}
                  strokeDasharray={limits[side] !== undefined ? undefined : "2 4"}
                  vectorEffect="non-scaling-stroke"
                />
              ),
          )}
      </svg>
      {selected && (
        <span className="pointer-events-none absolute top-0 left-0 z-10">
          {HANDLES.map((handle) => {
            const [x, y] = handlePoint(whole, handle);
            return (
              <span
                key={handle}
                onPointerDown={drag(handle)}
                onDoubleClick={() => clear(handle)}
                className={LIMIT_HANDLE}
                style={{ left: X(x), top: Y(y), scale: unzoom, cursor: CURSORS[handle] }}
              />
            );
          })}
        </span>
      )}
    </>
  );
}

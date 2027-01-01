import type { CSSProperties, ReactNode } from "react";
import { useView } from "@sprocket/ui/hooks/use-canvas-view";
import type { Box } from "@sprocket/ui/lib/canvas-box";
import { px, type CanvasView } from "@sprocket/ui/lib/canvas-view";
import { useCheckerStyle } from "./checkerStyle.ts";

const placed = (box: Box): CSSProperties => ({
  left: px(box.x),
  top: px(box.y),
  width: px(box.w),
  height: px(box.h),
});

/** A box over the picture, in the picture's pixels. */
export function BoxAt({ box, style, ...props }: { box: Box } & React.ComponentProps<"div">) {
  return <div {...props} style={{ ...placed(box), ...style }} />;
}

/** The picture's area, with the checkerboard that shows where it's see-through. */
export function Picture({
  width,
  height,
  children,
}: {
  width: number;
  height: number;
  children: ReactNode;
}) {
  const checker = useCheckerStyle();
  return (
    <div className="relative" style={{ width: px(width), height: px(height), ...checker }}>
      {children}
    </div>
  );
}

export function GridLines({
  view,
  width,
  height,
  step,
}: {
  view: CanvasView;
  width: number;
  height: number;
  step: number;
}) {
  const shown = useView(view, (v) => v.zoom * step >= 4);
  if (!shown) return null;
  return (
    <div
      className="pointer-events-none absolute top-0 left-0"
      style={{
        width: px(width),
        height: px(height),
        backgroundImage:
          "linear-gradient(to right, rgb(128 128 128 / 0.35) 1px, transparent 1px), linear-gradient(to bottom, rgb(128 128 128 / 0.35) 1px, transparent 1px)",
        backgroundSize: `${px(step)} ${px(step)}`,
      }}
    />
  );
}

/** A size or an angle under a box while it's dragged. */
export function DragLabel({ turned, children }: { turned?: number; children: ReactNode }) {
  return (
    <span
      // Upright, however its box is turned.
      style={turned ? { rotate: `${-turned}deg` } : undefined}
      className="absolute top-full left-1/2 mt-1.5 -translate-x-1/2 rounded-sm bg-info px-1 text-2xs leading-4 whitespace-nowrap text-background tabular-nums"
    >
      {children}
    </span>
  );
}

/** The picture's edge and its handles, for cropping or growing it. */
export function CanvasEdge({
  live,
  width,
  height,
  children,
}: {
  live: Box | undefined;
  width: number;
  height: number;
  children: ReactNode;
}) {
  const box = live ?? { x: 0, y: 0, w: width, h: height };
  return (
    <>
      <BoxAt box={box} className="pointer-events-none absolute border border-info">
        {live && (
          <DragLabel>
            {box.w}×{box.h}
          </DragLabel>
        )}
      </BoxAt>
      <div className={live && "opacity-0"}>{children}</div>
    </>
  );
}

import { RiFullscreenLine, RiZoomInLine, RiZoomOutLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import * as React from "react";
import { Toolbar, ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import { useCanvasPinch, useView } from "../hooks/use-canvas-view.ts";
import type { CanvasView } from "../lib/canvas-view.ts";

/**
 * The frame a canvas is worked on in. Scrolling or a two-finger drag pans, a pinch or a wheel
 * with Cmd or Ctrl zooms at the pointer, and so do the middle button and Space with a drag.
 * Children are placed with `px()`, from the canvas's corner.
 */
function CanvasFrame({
  ref,
  view,
  hand,
  className,
  onCancel,
  children,
  ...props
}: {
  ref: React.RefObject<HTMLDivElement | null>;
  view: CanvasView;
  /** One finger or the main button pans instead of using a tool. */
  hand?: boolean;
  /** A second finger landed, so what the first one began is a pinch. */
  onCancel?: () => void;
  children: React.ReactNode;
} & Omit<React.ComponentProps<"div">, "ref">) {
  const origin = React.useRef<HTMLDivElement>(null);
  const pinch = useCanvasPinch(view, onCancel);

  React.useLayoutEffect(() => {
    const [el, at] = [ref.current!, origin.current!];
    const place = () => {
      const { x, y, zoom } = view.get();
      at.style.transform = `translate(${x}px, ${y}px)`;
      at.style.setProperty("--zoom", String(zoom));
    };
    const stop = view.subscribe(place);
    const detach = view.attach(el);
    const unbind = view.bindPan(el);
    place();
    return () => {
      stop();
      unbind();
      detach();
    };
  }, [view, ref]);

  return (
    <div
      ref={ref}
      data-slot="canvas-frame"
      {...props}
      {...pinch.handlers}
      className={cn(
        "relative min-h-0 min-w-0 flex-1 touch-none overflow-clip outline-none select-none data-panning:cursor-grabbing!",
        hand && "cursor-grab!",
        className,
      )}
      tabIndex={-1}
      onPointerDownCapture={(e) => {
        if (!(e.target as HTMLElement).closest("input"))
          ref.current?.focus({ preventScroll: true });
        pinch.press(e);
      }}
      onPointerDown={(e) => {
        if (hand) view.pointerdown(e.nativeEvent);
        else props.onPointerDown?.(e);
      }}
    >
      <div ref={origin} className="absolute top-0 left-0">
        {children}
      </div>
    </div>
  );
}

/** The view's zoom, as a toolbar. `children` go before it. */
function ZoomControls({
  view,
  onFit,
  className,
  children,
}: {
  view: CanvasView;
  onFit?: () => void;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <Toolbar aria-label="View" className={cn("gap-0.5", className)}>
      {children}
      <ZoomButtons view={view} onFit={onFit} />
    </Toolbar>
  );
}

/** The buttons of ZoomControls, for a toolbar that has more. */
function ZoomButtons({ view, onFit = view.fit }: { view: CanvasView; onFit?: () => void }) {
  const percent = useView(view, (v) => Math.round(v.zoom * 100));
  const smallest = useView(view, (v) => v.zoom <= view.limits.min);
  const largest = useView(view, (v) => v.zoom >= view.limits.max);
  return (
    <>
      <ToolbarButton
        size="icon-sm"
        variant="ghost"
        aria-label="Zoom Out"
        tooltip="Zoom Out"
        disabled={smallest}
        onClick={() => view.step(-1)}
      >
        <RiZoomOutLine />
      </ToolbarButton>
      <ToolbarButton
        size="sm"
        variant="ghost"
        tooltip="Actual Size"
        className="min-w-11 px-1 text-2xs tabular-nums"
        onClick={() => view.zoomTo(1)}
      >
        {percent}%
      </ToolbarButton>
      <ToolbarButton
        size="icon-sm"
        variant="ghost"
        aria-label="Zoom In"
        tooltip="Zoom In"
        disabled={largest}
        onClick={() => view.step(1)}
      >
        <RiZoomInLine />
      </ToolbarButton>
      <ToolbarButton
        size="icon-sm"
        variant="ghost"
        aria-label="Zoom to Fit"
        tooltip="Zoom to Fit"
        onClick={onFit}
      >
        <RiFullscreenLine />
      </ToolbarButton>
    </>
  );
}

export { CanvasFrame, ZoomButtons, ZoomControls };

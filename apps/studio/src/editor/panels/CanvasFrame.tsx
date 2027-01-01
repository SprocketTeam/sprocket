import { useRef } from "react";
import { CanvasFrame as Frame } from "@sprocket/ui/chrome/canvas-frame";
import { useZoomTarget } from "../shell/zoomTargets.ts";

export { ZoomControls } from "@sprocket/ui/chrome/canvas-frame";

/** A canvas in a panel, which the studio's zoom commands reach. */
export function CanvasFrame(props: Omit<React.ComponentProps<typeof Frame>, "ref">) {
  const frame = useRef<HTMLDivElement>(null);
  useZoomTarget(frame, { zoom: props.view.step, reset: () => props.view.zoomTo(1) });
  return <Frame ref={frame} {...props} />;
}

import { createDrags } from "@sprocket/ui/hooks/use-canvas-drags";
import { kept } from "../../hot.ts";

/** The Scene view's one drag, whichever node or handle it's on, so a pinch can cancel it. */
export const sceneDrags = kept(import.meta.hot, "sceneDrags", createDrags);

/** Takes a press on a handle, so nothing under it hears it. */
export function gripped(e: React.PointerEvent, run: () => void) {
  if (e.button !== 0) return;
  e.stopPropagation();
  run();
  // After the drag has it, because ui-sdk leaves a prevented press alone.
  e.preventDefault();
}

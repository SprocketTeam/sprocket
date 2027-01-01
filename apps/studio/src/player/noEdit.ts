import type { createDrags as realDrags } from "@sprocket/ui/hooks/use-canvas-drags";

// Stands in for what only the Scene view shows (`player.ts`): handles, arrows, and drags on the canvas.
const nothing = () => null;
export const Gizmo = nothing;
export const MoveArrows = nothing;
export const AnchorMark = nothing;
export const HiddenMark = nothing;
export const CameraMark = nothing;
export const CameraOverlay = nothing;

export const transform = () => {};

const ignore = () => {};
export const createDrags = (): ReturnType<typeof realDrags> => ({
  follow: ignore,
  move: ignore,
  resize: ignore,
  draw: ignore,
  lasso: ignore,
  span: ignore,
  isDragging: () => false,
  cancel: ignore,
});

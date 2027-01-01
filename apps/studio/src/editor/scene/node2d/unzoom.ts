import { useContext } from "react";
import { useStudio } from "../../../project/store.ts";
import { gizmoScale } from "../viewMath.ts";
import { parentScale, ViewZoom } from "../viewZoom.ts";

// One over the screen pixels per pixel where the node's handles draw, so they keep their size.
export function useUnzoom(id: string, own = 1) {
  const zoom = useContext(ViewZoom);
  const parents = useStudio(() => parentScale(id));
  return gizmoScale(zoom, parents * own);
}

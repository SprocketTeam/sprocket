import type { RefObject } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { isInsideInstance } from "../../project/instances.ts";
import { findNode, isA, withStyles, type Scene } from "../../project/model.ts";
import { useStudio } from "../../project/store.ts";
import { defaultsOf } from "../../project/style.ts";
import { useOtherPicked } from "./nodeSelection.ts";
import { nodeAt, type Rect } from "./pageOutlines.ts";
import { resizeAbsolute } from "./screen/resizeAbsolute.ts";

const HANDLES = [
  [-1, -1, "cursor-nwse-resize"],
  [0, -1, "cursor-ns-resize"],
  [1, -1, "cursor-nesw-resize"],
  [-1, 0, "cursor-ew-resize"],
  [1, 0, "cursor-ew-resize"],
  [-1, 1, "cursor-nesw-resize"],
  [0, 1, "cursor-ns-resize"],
  [1, 1, "cursor-nwse-resize"],
] as const;

/** Handles that resize the selected control, when it's placed rather than in the page's flow. */
export function PageHandles({
  scene,
  id,
  page,
  box,
}: {
  scene: Scene;
  id: string;
  page: RefObject<HTMLElement | null>;
  box: Rect;
}) {
  const styles = useStudio((s) => s.project.styles);
  const others = useOtherPicked();
  const found = isInsideInstance(id) ? null : findNode(scene.root, id);
  if (!found || others.length || !isA(found.type, "Control") || found.type === "Canvas")
    return null;
  const node = withStyles({ styles }, found);
  const p = { ...defaultsOf(node.type), ...node.props };
  if (p.position !== "absolute") return null;
  // The outline around a turned or scaled control isn't its own box.
  if (Number(p.rotation) || p.scaleX !== 1 || p.scaleY !== 1) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute" style={box}>
      {HANDLES.map(([x, y, cursor]) => (
        <span
          key={`${x},${y}`}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            const el = page.current && nodeAt(page.current, id);
            if (el) resizeAbsolute(e, el, node, p, [x, y]);
          }}
          className={cn(
            "pointer-events-auto absolute size-2 -translate-1/2 rounded-[2px] border border-white bg-info hover:brightness-125",
            cursor,
          )}
          style={{ left: `${(x + 1) * 50}%`, top: `${(y + 1) * 50}%` }}
        />
      ))}
    </div>
  );
}

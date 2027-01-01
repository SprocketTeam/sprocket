import { RiEyeOffLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { findNode, findParent, isA, locateNode, type SceneNode } from "../../../project/model.ts";
import { store, useStudio } from "../../../project/store.ts";
import { useSetting } from "../../../settings.ts";
import { GIZMO_MIN } from "../viewMath.ts";
import { type Gesture, transform } from "./gesture.ts";
import { wrapperOf } from "./playDrag.ts";
import { fitTree, pin } from "./measure.ts";
import { useUnzoom } from "./unzoom.ts";

const LIT = "brightness-125 hover:brightness-150 data-active:brightness-200";

const GRIP = cn(
  "pointer-events-auto absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-[2px] border border-white bg-info",
  LIT,
);

const CORNERS = [
  [0, 0],
  [100, 0],
  [0, 100],
  [100, 100],
] as const;

const EDGES = [
  [50, 0, "height", -1],
  [50, 100, "height", 1],
  [0, 50, "width", -1],
  [100, 50, "width", 1],
] as const;

const RESIZE = ["cursor-ew-resize", "cursor-nwse-resize", "cursor-ns-resize", "cursor-nesw-resize"];

// The resize arrow that points away from the middle through this handle, once the node is turned.
function resizeCursor(x: number, y: number, turned: number) {
  const angle = (Math.atan2(y - 50, x - 50) * 180) / Math.PI + turned;
  return RESIZE[((Math.round(angle / 45) % 4) + 4) % 4]!;
}

const isBox = (node: SceneNode) => node.type === "Shape2D" || node.type === "Mask2D";

// Nested game nodes turn with their parents.
function totalRotation(id: string) {
  const root = locateNode(store.state.project, id)?.scene.root ?? null;
  let total = 0;
  for (let n = findNode(root, id); n; n = findParent(root, n.id))
    if (isA(n.type, "Node2D")) total += Number(n.props.rotation ?? 0);
  return total;
}

// Unity-style handles, drawn in canvas pixels so the node's scale doesn't resize them:
// corner squares to resize a shape (or scale), edge squares to change width and height, a knob to rotate.
// The frame is exactly what the node draws, however small; resizing stops at GIZMO_MIN on screen.
export function Gizmo({ node, tree, marked }: { node: SceneNode; tree: boolean; marked: boolean }) {
  const turned = useStudio(() => totalRotation(node.id));
  const unzoom = useUnzoom(node.id);
  const at = pin.useValue();
  // Around the children, every handle works: none sits on the anchor.
  const mirror = (n: number, flip: boolean) => Math.round((flip ? 1 - n : n) * 1e4) / 100;
  const mine = !tree && at?.id === node.id ? at : null;
  const ax = mine ? mirror(mine.x, Number(node.props.scaleX ?? 1) < 0) : -1;
  const ay = mine ? mirror(mine.y, Number(node.props.scaleY ?? 1) < 0) : -1;
  const cornersResize = useSetting("scene.cornersResize");
  const start =
    (gesture: Gesture, side = 1, sideY = 1) =>
    (e: React.PointerEvent) =>
      transform(e, gesture, node, wrapperOf(e), side, sideY);
  // Shapes have a width and height, so a corner resizes them; Shift (or the setting) scales.
  const corner = (x: number, y: number) => (e: React.PointerEvent) => {
    const resize = isBox(node) && cornersResize !== e.shiftKey;
    if (resize) start("size", x ? 1 : -1, y ? 1 : -1)(e);
    else start("scale")(e);
  };
  return (
    <span
      aria-hidden
      ref={tree ? fitTree : undefined}
      className="pointer-events-none absolute top-0 left-0 z-10"
      style={{
        width: "calc(var(--w, 0) * var(--asx) * 1px)",
        height: "calc(var(--h, 0) * var(--asy) * 1px)",
        transformOrigin: "0 0",
        // A flipped node's box starts from its far side.
        transform:
          "rotate(calc(var(--r) * 1deg)) translate(calc(min(var(--x0, 0) * var(--sx), (var(--x0, 0) + var(--w, 0)) * var(--sx)) * 1px), calc(min(var(--y0, 0) * var(--sy), (var(--y0, 0) + var(--h, 0)) * var(--sy)) * 1px))",
      }}
    >
      <span
        className="absolute border-info"
        // The line sits just outside, so the box inside it is the node's own size.
        style={{ inset: -unzoom, borderWidth: unzoom, borderStyle: "solid" }}
      >
        {/* A handle on the anchor can't scale anything: it moves, or the anchor's ring stands in for it. */}
        {CORNERS.filter(([x, y]) => !marked || x !== ax || y !== ay).map(([x, y]) => {
          const pivot = x === ax && y === ay;
          return (
            <span
              key={`${x},${y}`}
              onPointerDown={pivot ? start("move") : corner(x, y)}
              className={cn(GRIP, pivot ? "cursor-move" : resizeCursor(x, y, turned))}
              style={{ left: `${x}%`, top: `${y}%`, scale: unzoom }}
            />
          );
        })}
        {isBox(node) &&
          EDGES.filter(([x, y, gesture]) => (gesture === "width" ? x !== ax : y !== ay)).map(
            ([x, y, gesture, side]) => (
              <span
                key={`${x},${y}`}
                onPointerDown={start(gesture, side)}
                className={cn(GRIP, "rounded-full", resizeCursor(x, y, turned))}
                style={{ left: `${x}%`, top: `${y}%`, scale: unzoom }}
              />
            ),
          )}
        <span
          className="absolute bottom-full left-1/2 flex origin-bottom -translate-x-1/2 flex-col items-center"
          style={{ scale: unzoom }}
        >
          <span
            onPointerDown={start("rotate")}
            className={cn(
              "pointer-events-auto size-2.5 cursor-grab rounded-full border border-white bg-info data-active:cursor-grabbing",
              LIT,
            )}
          />
          <span className="h-4 w-px bg-info brightness-125" />
        </span>
      </span>
    </span>
  );
}

// Arrows point along the screen's x and y whatever the node's rotation, like Unity's global mode.
export function MoveArrows({ node }: { node: SceneNode }) {
  const unzoom = useUnzoom(node.id);
  const start = (gesture: Gesture) => (e: React.PointerEvent) =>
    transform(e, gesture, node, wrapperOf(e));
  const arrow = cn("pointer-events-auto absolute top-0 left-0 flex", LIT);
  // On a node smaller than the gizmo's frame, the arrows start outside it so they don't cover it.
  const small = `clamp(0, ${GIZMO_MIN} - min(var(--w, 64) * var(--asx), var(--h, 64) * var(--asy)) / ${unzoom}, 1)`;
  const out = `calc(${small} * ${GIZMO_MIN / 2 + 4}px)`;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute top-0 left-0 z-10 origin-top-left"
      style={{ scale: unzoom }}
    >
      <span
        onPointerDown={start("moveX")}
        className={cn(arrow, "h-2.5 w-10 -translate-y-1/2 cursor-ew-resize items-center")}
        style={{ left: out }}
      >
        <span className="h-0.5 flex-1 bg-red-500" />
        <span className="size-0 border-y-4 border-l-[6px] border-y-transparent border-l-red-500" />
      </span>
      <span
        onPointerDown={start("moveY")}
        className={cn(arrow, "h-10 w-2.5 -translate-x-1/2 cursor-ns-resize flex-col items-center")}
        style={{ top: out }}
      >
        <span className="w-0.5 flex-1 bg-green-500" />
        <span className="size-0 border-x-4 border-t-[6px] border-x-transparent border-t-green-500" />
      </span>
      <span
        onPointerDown={start("move")}
        className={cn(
          "pointer-events-auto absolute -top-[3px] -left-[3px] size-1.5 cursor-move bg-yellow-400",
          LIT,
        )}
      />
    </span>
  );
}

// A ring on the node's anchor point, the spot it turns and scales around.
export function AnchorMark({ id, selected }: { id: string; selected: boolean }) {
  const unzoom = useUnzoom(id);
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute top-0 left-0 z-10 size-2 -translate-1/2 rounded-full border-2 shadow-[0_0_0_1px_rgb(0_0_0/0.4)]",
        selected ? "border-white bg-info" : "border-white/80",
      )}
      style={{ scale: unzoom }}
    />
  );
}

// Marks a hidden node at its top-left corner, the same size on screen at any zoom.
export function HiddenMark({ id, own }: { id: string; own: number }) {
  const unzoom = useUnzoom(id, own);
  return (
    <RiEyeOffLine
      aria-hidden
      className="pointer-events-none absolute top-0 left-0 z-10 size-4 origin-top-left text-fg drop-shadow"
      style={{ scale: unzoom }}
    />
  );
}

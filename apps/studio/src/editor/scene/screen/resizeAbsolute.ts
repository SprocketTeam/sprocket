import { handlePoint, type Handle } from "@sprocket/ui/lib/canvas-box";
import type { PropValue, SceneNode } from "../../../project/model.ts";
import { store } from "../../../project/store.ts";
import { PRESETS, styleOf } from "../../../project/style.ts";
import { gripped, sceneDrags } from "../sceneDrags.ts";
import { coord, tidy } from "../viewMath.ts";
import { pixels } from "./moveAbsolute.ts";

type Props = Record<string, PropValue>;
type End = -1 | 0 | 1;

export interface Placed {
  left: number;
  top: number;
  width: number;
  height: number;
  /** The size of the layout it's placed in. */
  layout: { width: number; height: number };
}

const AXES = {
  width: { near: "left", far: "right" },
  height: { near: "top", far: "bottom" },
} as const;

const MIN = 4;
const isAuto = (value: PropValue | undefined) => ["", "auto"].includes(String(value ?? "").trim());

/** The props that make a placed control `by` pixels longer at one end, with its other end kept still. */
function resizeAxis(p: Props, at: Placed, axis: "width" | "height", end: End, by: number): Props {
  if (!end) return {};
  const { near, far } = AXES[axis];
  const size = Math.max(MIN, tidy(at[axis] + by));
  const grown = size - at[axis];
  const moved = (side: string, d: number) => ({
    [side]: String(tidy(pixels(p[side], at.layout[axis]) + d)),
  });
  const sized = { [axis]: String(size) };
  const preset = PRESETS[String(p.anchor)]?.[axis === "width" ? 0 : 1];
  if (!preset) {
    if (end > 0 && !isAuto(p[near])) return sized;
    return { ...sized, [near]: String(tidy(at[near] - (end < 0 ? grown : 0))), [far]: "auto" };
  }
  if (preset === "fill")
    return { ...(!isAuto(p[axis]) && sized), ...moved(end < 0 ? near : far, -grown) };
  if (preset === "center") return { ...sized, ...moved(near, (grown / 2) * end) };
  const pinned = preset === far ? far : near;
  const pulls = pinned === far ? end > 0 : end < 0;
  return { ...sized, ...(pulls && moved(pinned, -grown)) };
}

export const resizedProps = (
  p: Props,
  at: Placed,
  [x, y]: readonly [End, End],
  by: { x: number; y: number },
): Props => ({
  ...resizeAxis(p, at, "width", x, by.x * x),
  ...resizeAxis(p, at, "height", y, by.y * y),
});

/** Drags a handle on a placed control's box. Escape puts it back. */
export function resizeAbsolute(
  e: React.PointerEvent,
  el: HTMLElement,
  node: SceneNode,
  p: Props,
  ends: readonly [End, End],
) {
  gripped(e, () => begin(e, el, node, p, ends));
}

function begin(
  e: React.PointerEvent,
  el: HTMLElement,
  node: SceneNode,
  p: Props,
  ends: readonly [End, End],
) {
  const zoom = el.getBoundingClientRect().width / el.offsetWidth || 1;
  const look = getComputedStyle(el);
  const layout = el.offsetParent;
  const at: Placed = {
    left: el.offsetLeft - (parseFloat(look.marginLeft) || 0),
    top: el.offsetTop - (parseFloat(look.marginTop) || 0),
    width: el.offsetWidth,
    height: el.offsetHeight,
    layout: { width: layout?.clientWidth ?? 0, height: layout?.clientHeight ?? 0 },
  };
  const before = el.style.cssText;
  const zoomed = (x: number, y: number) => ({ x: x / zoom, y: y / zoom });
  const [x, y] = ends;
  const handle = `${y < 0 ? "n" : y > 0 ? "s" : ""}${x < 0 ? "w" : x > 0 ? "e" : ""}` as Handle;
  const box = { x: at.left, y: at.top, w: at.width, h: at.height };
  let next: Props = {};
  sceneDrags.resize(
    { nativeEvent: e.nativeEvent, currentTarget: e.currentTarget as HTMLElement },
    handle,
    {
      box,
      toLocal: zoomed,
      keepSides: true,
      freeShape: true,
      onStep: ({ point, held }) => {
        const [fromX, fromY] = handlePoint(box, handle);
        next = resizedProps(p, at, ends, {
          x: coord(point.x - fromX, held.alt),
          y: coord(point.y - fromY, held.alt),
        });
        const style = styleOf(node.type, { ...p, ...next });
        for (const side of ["left", "top", "right", "bottom", "width", "height"] as const) {
          const value = style[side];
          el.style[side] = typeof value === "number" ? `${value}px` : (value ?? "");
        }
      },
      onResize: () => store.setProps(node.id, next),
      // React only writes styles that change, so the old ones go back before the props are saved.
      onEnd: () => void (el.style.cssText = before),
      say: () => `Resized ${node.name}`,
    },
  );
}

import { type PropValue, type SceneNode } from "../../../project/model.ts";
import { store } from "../../../project/store.ts";
import { PRESETS } from "../../../project/style.ts";
import { sceneDrags } from "../sceneDrags.ts";
import { coord, tidy } from "../viewMath.ts";

// A side's length in pixels inside a layout `size` wide or tall; auto is 0.
export function pixels(value: PropValue | undefined, size: number) {
  const v = String(value ?? "").trim();
  if (v.endsWith("%")) return (size * parseFloat(v)) / 100;
  return parseFloat(v) || 0;
}

/** Screen pixels per page pixel; a turned or scaled control's own box doesn't show it, so its layout's does. */
export function screenScale(el: HTMLElement) {
  const own = !el.style.rotate && !el.style.scale;
  const from = own ? el : ((el.offsetParent as HTMLElement | null) ?? el);
  return from.getBoundingClientRect().width / from.offsetWidth || 1;
}

// In edit mode an absolutely placed node is dragged into place, like a sprite. Escape puts it back.
export function moveAbsolute(e: React.PointerEvent, node: SceneNode, p: Record<string, PropValue>) {
  if (e.button !== 0 || e.altKey) return;
  const el = e.currentTarget as HTMLElement;
  const start = { left: el.offsetLeft, top: el.offsetTop };
  const zoom = screenScale(el);
  const box = el.offsetParent as HTMLElement | null;
  const preset = PRESETS[String(p.anchor)];
  // An anchored node is already shifted (-50% to center it); the drag adds to that, never replaces it.
  const base = el.style.translate;
  const [baseX = "0px", baseY = "0px"] = base.split(/\s+/).filter(Boolean);
  sceneDrags.move(
    { nativeEvent: e.nativeEvent, currentTarget: el },
    {
      toCanvas: (x, y) => ({ x: x / zoom, y: y / zoom }),
      land: ({ dx, dy }, { alt }) => ({ dx: coord(dx, alt), dy: coord(dy, alt) }),
      onStep: ({ dx, dy }) => {
        el.style.translate = `calc(${baseX} + ${dx}px) calc(${baseY} + ${dy}px)`;
      },
      onMove: ({ dx, dy }) => drop({ x: dx, y: dy }),
      onEnd: () => {
        // React only writes styles that change, so the anchor's own shift has to be put back by hand.
        el.style.translate = base;
      },
      say: (dx, dy) => `Moved ${node.name} by ${dx}, ${dy}`,
    },
  );
  // After the drag has it, because ui-sdk leaves a prevented press alone.
  e.preventDefault();

  function drop(by: { x: number; y: number }) {
    if (!preset) {
      store.setProps(node.id, {
        left: String(tidy(start.left + by.x)),
        top: String(tidy(start.top + by.y)),
        right: "auto",
        bottom: "auto",
      });
      return;
    }
    // Anchored: the sides it's pinned by move, so it stays pinned to the same edges.
    const [across, down] = preset;
    const w = box?.clientWidth ?? 0;
    const h = box?.clientHeight ?? 0;
    const next: Record<string, PropValue> = {};
    const shift = (side: string, size: number, d: number) => {
      next[side] = String(tidy(pixels(p[side], size) + d));
    };
    if (across !== "right") shift("left", w, by.x);
    if (across === "right" || across === "fill") shift("right", w, -by.x);
    if (down !== "bottom") shift("top", h, by.y);
    if (down === "bottom" || down === "fill") shift("bottom", h, -by.y);
    store.setProps(node.id, next);
  }
}

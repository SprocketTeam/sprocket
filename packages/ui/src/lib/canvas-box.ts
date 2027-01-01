export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
export type Handle = (typeof HANDLES)[number];

export const HANDLE_NAMES: Record<Handle, string> = {
  nw: "top left",
  n: "top",
  ne: "top right",
  e: "right",
  se: "bottom right",
  s: "bottom",
  sw: "bottom left",
  w: "left",
};

export const CURSORS: Record<Handle, string> = {
  nw: "nwse-resize",
  se: "nwse-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
  n: "ns-resize",
  s: "ns-resize",
  e: "ew-resize",
  w: "ew-resize",
};

export function handlePoint(box: Box, h: Handle): [number, number] {
  const x = h.includes("w") ? box.x : h.includes("e") ? box.x + box.w : box.x + box.w / 2;
  const y = h.includes("n") ? box.y : h.includes("s") ? box.y + box.h : box.y + box.h / 2;
  return [x, y];
}

/** The box with one side or corner dragged to x, y; `keep` holds its shape. */
export function resizeBox(from: Box, h: Handle, x: number, y: number, keep: boolean): Box {
  const left = h.includes("w") ? x : from.x;
  const right = h.includes("e") ? x : from.x + from.w;
  const top = h.includes("n") ? y : from.y;
  const bottom = h.includes("s") ? y : from.y + from.h;
  const box = {
    x: Math.min(left, right),
    y: Math.min(top, bottom),
    w: Math.abs(right - left),
    h: Math.abs(bottom - top),
  };
  if (!keep || !from.w || !from.h || h.length !== 2) return box;
  const scale = Math.max(box.w / from.w, box.h / from.h);
  const [w, height] = [from.w * scale, from.h * scale];
  return {
    x: h.includes("w") ? from.x + from.w - w : from.x,
    y: h.includes("n") ? from.y + from.h - height : from.y,
    w,
    h: height,
  };
}

/** Whether a dragged side went past the other, which mirrors what's in the box. */
export const crossed = (from: Box, h: Handle, x: number, y: number) => ({
  across: h.includes("w") ? x > from.x + from.w : h.includes("e") && x < from.x,
  down: h.includes("n") ? y > from.y + from.h : h.includes("s") && y < from.y,
});

export function union(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const r = Math.max(...boxes.map((b) => b.x + b.w));
  const b = Math.max(...boxes.map((b) => b.y + b.h));
  return { x, y, w: r - x, h: b - y };
}

/** The part of a box inside a picture this big, or null outside it. */
export function clipBox(box: Box, width: number, height: number): Box | null {
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  const w = Math.min(width, box.x + box.w) - x;
  const h = Math.min(height, box.y + box.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

export const boxesTouch = (a: Box, b: Box) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Lines a box can line up with: the sides and the middle of each target. */
export const guidesOf = (boxes: Box[]) => ({
  xs: boxes.flatMap((b) => [b.x, b.x + b.w / 2, b.x + b.w]),
  ys: boxes.flatMap((b) => [b.y, b.y + b.h / 2, b.y + b.h]),
});

/** How far to move `places` so the nearest of them lands on a line within `reach`, and that line. */
export function lineUp(places: number[], lines: number[], reach: number) {
  let best: { by: number; line: number } | undefined;
  for (const place of places)
    for (const line of lines) {
      const by = line - place;
      if (Math.abs(by) <= reach && (!best || Math.abs(by) < Math.abs(best.by))) best = { by, line };
    }
  return best;
}

/** The box on whole pixels, at least one each way. */
export function wholeBox(box: Box): Box {
  const [x, y] = [Math.round(box.x), Math.round(box.y)];
  return {
    x,
    y,
    w: Math.max(1, Math.round(box.x + box.w) - x),
    h: Math.max(1, Math.round(box.y + box.h) - y),
  };
}

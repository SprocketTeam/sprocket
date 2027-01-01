import type { Grid, Rect } from "../../../project/sheetCutter.ts";
import { wholeBox } from "@sprocket/ui/lib/canvas-box";

export type SliceMode = "size" | "count" | "find" | "free";

export const cellKey = (c: Rect) => `${c.x},${c.y},${c.w},${c.h}`;

/** A box in whole pixels, inside the sheet. */
export function keepIn(box: Rect, width: number, height: number): Rect {
  const b = wholeBox(box);
  const [w, h] = [Math.min(width, b.w), Math.min(height, b.h)];
  return {
    x: Math.max(0, Math.min(width - w, b.x)),
    y: Math.max(0, Math.min(height - h, b.y)),
    w,
    h,
  };
}

/** The grid whose first cell is this box: its corner is the offset. */
export const gridFrom = (grid: Grid, first: Rect): Grid => ({
  ...grid,
  offsetX: first.x,
  offsetY: first.y,
  width: first.w,
  height: first.h,
});

export const firstCell = (grid: Grid): Rect => ({
  x: grid.offsetX,
  y: grid.offsetY,
  w: grid.width,
  h: grid.height,
});

/** The kept cells in the order they were dragged into; new ones go last. */
export function inOrder(cells: readonly Rect[], order: readonly string[]): Rect[] {
  const place = new Map(order.map((key, i) => [key, i]));
  return cells
    .map((cell, i) => ({ cell, at: place.get(cellKey(cell)) ?? order.length + i }))
    .sort((a, b) => a.at - b.at)
    .map(({ cell }) => cell);
}

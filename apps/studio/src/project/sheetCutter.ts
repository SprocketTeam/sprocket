import { anchorPoint } from "./model.ts";

/** RGBA bytes, like the browser's ImageData. */
export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Grid {
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  spacingX: number;
  spacingY: number;
}

export type Rgb = [number, number, number];

export interface Emptiness {
  /** Pixels at or below this alpha (0 to 255) count as empty. */
  alpha: number;
  /** A flat background color that counts as empty too. */
  background: Rgb | null;
}

export const NO_EMPTINESS: Emptiness = { alpha: 0, background: null };

export function makePixels(width: number, height: number): Pixels {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

const COLOR_TOLERANCE = 8;

function emptyAt(px: Pixels, i: number, e: Emptiness) {
  const d = px.data;
  if (d[i + 3]! <= e.alpha) return true;
  const bg = e.background;
  return (
    !!bg &&
    Math.abs(d[i]! - bg[0]) <= COLOR_TOLERANCE &&
    Math.abs(d[i + 1]! - bg[1]) <= COLOR_TOLERANCE &&
    Math.abs(d[i + 2]! - bg[2]) <= COLOR_TOLERANCE
  );
}

/** The cells of a grid that fit whole inside the picture, row by row. */
export function gridCells(width: number, height: number, g: Grid): Rect[] {
  const w = Math.floor(g.width);
  const h = Math.floor(g.height);
  if (w < 1 || h < 1) return [];
  const cells: Rect[] = [];
  for (let y = g.offsetY; y + h <= height; y += h + Math.max(0, g.spacingY))
    for (let x = g.offsetX; x + w <= width; x += w + Math.max(0, g.spacingX))
      cells.push({ x, y, w, h });
  return cells;
}

/** The grid that splits the picture into this many columns and rows. */
export function gridOfCount(width: number, height: number, columns: number, rows: number): Grid {
  return {
    width: Math.max(1, Math.floor(width / Math.max(1, columns))),
    height: Math.max(1, Math.floor(height / Math.max(1, rows))),
    offsetX: 0,
    offsetY: 0,
    spacingX: 0,
    spacingY: 0,
  };
}

/** The background color when all four corners are the same opaque color, else none. */
export function cornerBackground(px: Pixels): Rgb | null {
  const { width: w, height: h, data: d } = px;
  if (!w || !h) return null;
  const corners = [0, w - 1, (h - 1) * w, h * w - 1].map((p) => p * 4);
  const first = corners[0]!;
  if (d[first + 3]! < 255) return null;
  const same = corners.every(
    (i) =>
      d[i + 3] === 255 &&
      Math.abs(d[i]! - d[first]!) <= COLOR_TOLERANCE &&
      Math.abs(d[i + 1]! - d[first + 1]!) <= COLOR_TOLERANCE &&
      Math.abs(d[i + 2]! - d[first + 2]!) <= COLOR_TOLERANCE,
  );
  return same ? [d[first]!, d[first + 1]!, d[first + 2]!] : null;
}

/** Whether nothing in the rectangle is drawn. */
export function isBlank(px: Pixels, r: Rect, e: Emptiness): boolean {
  for (let y = r.y; y < r.y + r.h; y++)
    for (let x = r.x; x < r.x + r.w; x++) if (!emptyAt(px, (y * px.width + x) * 4, e)) return false;
  return true;
}

/** For each column (or row), whether it's empty all the way down (or across). */
function emptyLines(px: Pixels, e: Emptiness, columns: boolean): boolean[] {
  const { width, height } = px;
  const count = columns ? width : height;
  const length = columns ? height : width;
  const lines: boolean[] = [];
  for (let a = 0; a < count; a++) {
    let empty = true;
    for (let b = 0; b < length && empty; b++) {
      const i = columns ? (b * width + a) * 4 : (a * width + b) * 4;
      empty = emptyAt(px, i, e);
    }
    lines.push(empty);
  }
  return lines;
}

interface Axis {
  size: number;
  offset: number;
  spacing: number;
}

const MAX_OFFSET = 16;
const MAX_SPACING = 16;

/**
 * Cells along one axis: the smallest repeating step whose gaps and edges all fall on empty lines,
 * with no drawing cut in two. Plain grids win over ones with an offset or spacing.
 */
function detectAxis(empty: boolean[]): Axis | null {
  const length = empty.length;
  const runs: [number, number][] = [];
  for (let i = 0; i < length; i++) {
    if (empty[i]) continue;
    const start = i;
    while (i < length && !empty[i]) i++;
    runs.push([start, i]);
  }
  if (!runs.length) return null;
  const longest = Math.max(...runs.map(([s, e]) => e - s));
  const emptyBefore = [0];
  for (let i = 0; i < length; i++) emptyBefore.push(emptyBefore[i]! + (empty[i] ? 1 : 0));
  const allEmpty = (from: number, to: number) =>
    emptyBefore[to]! - emptyBefore[from]! === to - from;
  for (let spacing = 0; spacing <= MAX_SPACING; spacing++)
    for (let offset = 0; offset <= MAX_OFFSET; offset++) {
      if (!allEmpty(0, offset)) break;
      for (let size = Math.max(1, longest); size * 2 + spacing + offset <= length; size++) {
        const step = size + spacing;
        const count = Math.floor((length - offset + spacing) / step);
        const left = length - offset - (count * step - spacing);
        if (left !== 0 && left !== offset) continue;
        if (!allEmpty(length - left, length)) continue;
        let fits = true;
        for (let k = 0; k < count - 1 && fits; k++)
          fits = allEmpty(offset + k * step + size, offset + (k + 1) * step);
        for (const [s, e] of runs) {
          if (!fits) break;
          const cell = Math.floor((s - offset) / step);
          const start = offset + cell * step;
          fits = s >= start && e <= start + size;
        }
        if (fits) return { size, offset, spacing };
      }
    }
  return null;
}

/**
 * A grid that fits the drawings: from repeating empty columns and rows. An axis with no repeat is
 * one cell the whole way. None when the picture is blank or no grid fits either way.
 */
export function detectGrid(px: Pixels, e: Emptiness): Grid | null {
  const columns = emptyLines(px, e, true);
  if (columns.every(Boolean)) return null;
  const across = detectAxis(columns);
  const down = detectAxis(emptyLines(px, e, false));
  if (!across && !down) return null;
  return {
    width: across?.size ?? px.width,
    height: down?.size ?? px.height,
    offsetX: across?.offset ?? 0,
    offsetY: down?.offset ?? 0,
    spacingX: across?.spacing ?? 0,
    spacingY: down?.spacing ?? 0,
  };
}

export interface IslandOptions extends Emptiness {
  /** Drawings this close (in pixels) or closer are one sprite, so a sword stays with its hand. */
  merge: number;
  /** Specks narrower and shorter than this are left out. */
  minSize: number;
}

/** Each separate drawing's box, joined when they're close, in reading order. */
export function findIslands(px: Pixels, o: IslandOptions): Rect[] {
  const { width, height } = px;
  const seen = new Uint8Array(width * height);
  const boxes: Rect[] = [];
  const stack: number[] = [];
  for (let start = 0; start < width * height; start++) {
    if (seen[start] || emptyAt(px, start * 4, o)) continue;
    let [x0, y0, x1, y1] = [width, height, -1, -1];
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % width;
      const y = (p - x) / width;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const n = ny * width + nx;
          if (seen[n] || emptyAt(px, n * 4, o)) continue;
          seen[n] = 1;
          stack.push(n);
        }
    }
    boxes.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
  }
  return readingOrder(
    mergeClose(boxes, o.merge).filter((b) => b.w >= o.minSize || b.h >= o.minSize),
  );
}

function gap(a: Rect, b: Rect) {
  const dx = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w));
  const dy = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));
  return Math.max(dx, dy);
}

function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  };
}

function mergeClose(boxes: Rect[], distance: number): Rect[] {
  const out = [...boxes];
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < out.length && !merged; i++)
      for (let j = i + 1; j < out.length; j++)
        if (gap(out[i]!, out[j]!) <= distance) {
          out[i] = union(out[i]!, out[j]!);
          out.splice(j, 1);
          merged = true;
          break;
        }
  }
  return out;
}

/** Row by row, top to bottom, then left to right; boxes whose middles share a band are one row. */
export function readingOrder(boxes: Rect[]): Rect[] {
  const rows: { top: number; bottom: number; boxes: Rect[] }[] = [];
  for (const box of [...boxes].sort((a, b) => a.y - b.y)) {
    const middle = box.y + box.h / 2;
    const row = rows.find((r) => middle >= r.top && middle <= r.bottom);
    if (row) {
      row.boxes.push(box);
      row.top = Math.min(row.top, box.y);
      row.bottom = Math.max(row.bottom, box.y + box.h);
    } else rows.push({ top: box.y, bottom: box.y + box.h, boxes: [box] });
  }
  return rows.flatMap((r) => r.boxes.sort((a, b) => a.x - b.x));
}

/** One frame: the part of the sheet it shows, and where that sits in a frame of this size. */
export interface FrameCut {
  from: Rect;
  width: number;
  height: number;
  dx: number;
  dy: number;
}

/** Every frame the size of the biggest, placed by the anchor (feet stay put); or each its own size. */
export function layoutFrames(rects: Rect[], sameSize: boolean, anchor: string): FrameCut[] {
  const width = Math.max(0, ...rects.map((r) => r.w));
  const height = Math.max(0, ...rects.map((r) => r.h));
  const at = anchorPoint(anchor);
  return rects.map((r) =>
    sameSize
      ? {
          from: r,
          width,
          height,
          dx: Math.floor((width - r.w) * at.x),
          dy: Math.floor((height - r.h) * at.y),
        }
      : { from: r, width: r.w, height: r.h, dx: 0, dy: 0 },
  );
}

/** A frame's pixels, with the background color cleared to transparent. */
export function cropFrame(px: Pixels, cut: FrameCut, background: Rgb | null): Pixels {
  const out = makePixels(cut.width, cut.height);
  const clear: Emptiness = { alpha: -1, background };
  for (let y = 0; y < cut.from.h; y++)
    for (let x = 0; x < cut.from.w; x++) {
      const sx = cut.from.x + x;
      const sy = cut.from.y + y;
      const tx = cut.dx + x;
      const ty = cut.dy + y;
      if (sx >= px.width || sy >= px.height || tx >= cut.width || ty >= cut.height) continue;
      const i = (sy * px.width + sx) * 4;
      if (background && emptyAt(px, i, clear)) continue;
      out.data.set(px.data.subarray(i, i + 4), (ty * cut.width + tx) * 4);
    }
  return out;
}

/** Small sprites are pixel art: they're drawn sharp when scaled up. */
export const PIXEL_ART_CELL = 64;

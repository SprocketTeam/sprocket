import { makePixels, type Pixels, type Rect } from "./sheetCutter.ts";

/** A color as bytes, alpha 0 to 255. */
export type Rgba = [number, number, number, number];

export const TRANSPARENT: Rgba = [0, 0, 0, 0];

export const copyPixels = (px: Pixels): Pixels => ({
  width: px.width,
  height: px.height,
  data: new Uint8ClampedArray(px.data),
});

export function pixelAt(px: Pixels, x: number, y: number): Rgba {
  if (x < 0 || y < 0 || x >= px.width || y >= px.height) return TRANSPARENT;
  const i = (y * px.width + x) * 4;
  const d = px.data;
  return [d[i]!, d[i + 1]!, d[i + 2]!, d[i + 3]!];
}

/** `color` laid over `under`, the way a translucent paint covers what's there. */
function over(under: Rgba, color: Rgba): Rgba {
  const a = color[3] / 255;
  if (a >= 1) return color;
  const b = under[3] / 255;
  const out = a + b * (1 - a);
  if (out <= 0) return TRANSPARENT;
  const mix = (c: number, u: number) => Math.round((c * a + u * b * (1 - a)) / out);
  return [
    mix(color[0], under[0]),
    mix(color[1], under[1]),
    mix(color[2], under[2]),
    Math.round(out * 255),
  ];
}

/**
 * One stroke or shape: every pixel it covers is painted once, over what was there when it began,
 * so a translucent brush doesn't darken where its dabs overlap.
 */
export class Stroke {
  private readonly touched: Uint8Array;
  constructor(
    readonly px: Pixels,
    private readonly base: Pixels,
    private readonly color: Rgba,
    private readonly erase = false,
  ) {
    this.touched = new Uint8Array(px.width * px.height);
  }

  plot(x: number, y: number) {
    const { px } = this;
    if (x < 0 || y < 0 || x >= px.width || y >= px.height) return;
    const p = y * px.width + x;
    if (this.touched[p]) return;
    this.touched[p] = 1;
    const next = this.erase ? TRANSPARENT : over(pixelAt(this.base, x, y), this.color);
    px.data.set(next, p * 4);
  }

  /** A round dab `size` pixels across (a single pixel at size 1), centered on the pixel. */
  dab(cx: number, cy: number, size: number) {
    const s = Math.max(1, Math.round(size));
    const r = s / 2;
    const from = -Math.floor((s - 1) / 2);
    for (let dy = from; dy < from + s; dy++)
      for (let dx = from; dx < from + s; dx++) {
        const ox = dx - from + 0.5 - r;
        const oy = dy - from + 0.5 - r;
        if (s <= 2 || ox * ox + oy * oy <= r * r) this.plot(cx + dx, cy + dy);
      }
  }

  line(x0: number, y0: number, x1: number, y1: number, size: number) {
    linePoints(x0, y0, x1, y1, (x, y) => this.dab(x, y, size));
  }
}

/** Every pixel on the line, ends included (Bresenham's algorithm). */
export function linePoints(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  visit: (x: number, y: number) => void,
) {
  let [x, y] = [Math.round(x0), Math.round(y0)];
  const [tx, ty] = [Math.round(x1), Math.round(y1)];
  const dx = Math.abs(tx - x);
  const dy = -Math.abs(ty - y);
  const sx = x < tx ? 1 : -1;
  const sy = y < ty ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    visit(x, y);
    if (x === tx && y === ty) return;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

/** The box two corners make, ends included. */
export function boxOf(x0: number, y0: number, x1: number, y1: number): Rect {
  const x = Math.min(x0, x1);
  const y = Math.min(y0, y1);
  return { x, y, w: Math.abs(x1 - x0) + 1, h: Math.abs(y1 - y0) + 1 };
}

/** The corner a drag ends at, made square (Shift) by the longer side. */
export function squareEnd(x0: number, y0: number, x1: number, y1: number) {
  const side = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  return { x: x0 + Math.sign(x1 - x0 || 1) * side, y: y0 + Math.sign(y1 - y0 || 1) * side };
}

/** The end of a straight line held to the nearest 45°, for Shift. */
export function angleEnd(x0: number, y0: number, x1: number, y1: number) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const turn = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 4;
  if (turn === 0) return { x: x1, y: y0 };
  if (Math.abs(turn) === 2) return { x: x0, y: y1 };
  const side = Math.max(Math.abs(dx), Math.abs(dy));
  return { x: x0 + Math.sign(dx || 1) * side, y: y0 + Math.sign(dy || 1) * side };
}

export function rectangle(stroke: Stroke, box: Rect, filled: boolean, width: number) {
  const { x, y, w, h } = box;
  if (filled) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) stroke.plot(i, j);
    return;
  }
  const [r, b] = [x + w - 1, y + h - 1];
  stroke.line(x, y, r, y, width);
  stroke.line(r, y, r, b, width);
  stroke.line(r, b, x, b, width);
  stroke.line(x, b, x, y, width);
}

/** An ellipse filling the box: each row's span from the ellipse's equation, so it's symmetric. */
export function ellipse(stroke: Stroke, box: Rect, filled: boolean, width: number) {
  const rx = box.w / 2;
  const ry = box.h / 2;
  const cx = box.x + rx;
  const spans: [number, number][] = [];
  for (let j = 0; j < box.h; j++) {
    const t = (j + 0.5 - ry) / ry;
    const half = rx * Math.sqrt(Math.max(0, 1 - t * t));
    const left = Math.round(cx - half);
    const right = Math.round(cx + half) - 1;
    spans.push([left, Math.max(left, right)]);
  }
  if (filled) {
    spans.forEach(([l, r], j) => {
      for (let i = l; i <= r; i++) stroke.plot(i, box.y + j);
    });
    return;
  }
  // The outline joins each row's ends to the next row's, so steep sides have no gaps.
  spans.forEach(([l, r], j) => {
    const next = spans[j + 1];
    const y = box.y + j;
    if (j === 0 || !next) stroke.line(l, y, r, y, width);
    if (next) {
      stroke.line(l, y, next[0], y + 1, width);
      stroke.line(r, y, next[1], y + 1, width);
    }
  });
}

const near = (a: Rgba, b: Rgba, tolerance: number) =>
  (a[3] === 0 && b[3] === 0) ||
  (Math.abs(a[0] - b[0]) <= tolerance &&
    Math.abs(a[1] - b[1]) <= tolerance &&
    Math.abs(a[2] - b[2]) <= tolerance &&
    Math.abs(a[3] - b[3]) <= tolerance);

/** Fills the area of like color around the pixel (4-connected, scanline); says whether anything changed. */
export function floodFill(px: Pixels, x: number, y: number, color: Rgba, tolerance = 0): boolean {
  const { width, height } = px;
  if (x < 0 || y < 0 || x >= width || y >= height) return false;
  const target = pixelAt(px, x, y);
  const paint = over(target, color);
  if (near(target, paint, 0)) return false;
  const base = copyPixels(px);
  const seen = new Uint8Array(width * height);
  const matches = (i: number, j: number) =>
    !seen[j * width + i] && near(pixelAt(base, i, j), target, tolerance);
  const stack: [number, number][] = [[x, y]];
  while (stack.length) {
    const [sx, sy] = stack.pop()!;
    let l = sx;
    while (l > 0 && matches(l - 1, sy)) l--;
    let r = sx;
    while (r < width - 1 && matches(r + 1, sy)) r++;
    for (let i = l; i <= r; i++) {
      if (seen[sy * width + i]) continue;
      seen[sy * width + i] = 1;
      px.data.set(over(pixelAt(base, i, sy), color), (sy * width + i) * 4);
      for (const ny of [sy - 1, sy + 1])
        if (ny >= 0 && ny < height && matches(i, ny)) stack.push([i, ny]);
    }
  }
  return true;
}

/** The part of the picture inside the box, as its own pixels. */
export function extract(px: Pixels, box: Rect): Pixels {
  const out = makePixels(box.w, box.h);
  for (let j = 0; j < box.h; j++)
    for (let i = 0; i < box.w; i++)
      out.data.set(pixelAt(px, box.x + i, box.y + j), (j * box.w + i) * 4);
  return out;
}

export function clearBox(px: Pixels, box: Rect) {
  for (let j = Math.max(0, box.y); j < Math.min(px.height, box.y + box.h); j++)
    for (let i = Math.max(0, box.x); i < Math.min(px.width, box.x + box.w); i++)
      px.data.set(TRANSPARENT, (j * px.width + i) * 4);
}

/** Lays `src` over the picture with its top-left at x, y; what falls outside is cut off. */
export function paste(px: Pixels, src: Pixels, x: number, y: number) {
  for (let j = 0; j < src.height; j++)
    for (let i = 0; i < src.width; i++) {
      const tx = x + i;
      const ty = y + j;
      if (tx < 0 || ty < 0 || tx >= px.width || ty >= px.height) continue;
      const p = (ty * px.width + tx) * 4;
      px.data.set(over(pixelAt(px, tx, ty), pixelAt(src, i, j)), p);
    }
}

export function flipped(px: Pixels, across: boolean): Pixels {
  const out = makePixels(px.width, px.height);
  for (let y = 0; y < px.height; y++)
    for (let x = 0; x < px.width; x++) {
      const [sx, sy] = across ? [px.width - 1 - x, y] : [x, px.height - 1 - y];
      out.data.set(pixelAt(px, sx, sy), (y * px.width + x) * 4);
    }
  return out;
}

/** A hex or rgba color from the color picker as bytes. */
export function rgbaOf(color: { r: number; g: number; b: number; a: number }): Rgba {
  return [color.r, color.g, color.b, Math.round(color.a * 255)];
}

export function hexOf([r, g, b, a]: Rgba): string {
  const h = (v: number) => v.toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}${a < 255 ? h(a) : ""}`;
}

/** The visible layers laid over each other, bottom first. */
export function composite(layers: Pixels[], width: number, height: number): Pixels {
  const out = makePixels(width, height);
  const d = out.data;
  for (const layer of layers) {
    const s = layer.data;
    for (let p = 0; p < d.length; p += 4) {
      const a = s[p + 3]!;
      if (!a) continue;
      if (a === 255 || !d[p + 3]) {
        d[p] = s[p]!;
        d[p + 1] = s[p + 1]!;
        d[p + 2] = s[p + 2]!;
        d[p + 3] = a;
        continue;
      }
      d.set(over([d[p]!, d[p + 1]!, d[p + 2]!, d[p + 3]!], [s[p]!, s[p + 1]!, s[p + 2]!, a]), p);
    }
  }
  return out;
}

export interface FillOptions {
  /** How far a color can be from the clicked one and still fill, 0 to 255. */
  tolerance: number;
  /** Only the area connected to the click, or every matching pixel in the picture. */
  contiguous: boolean;
  /** Also fills the soft pixels along the area's edge, by how much of the clicked color is in them. */
  antialias: boolean;
}

/**
 * The bucket: fills `target` where `sample` (the same pixels, or all layers together) matches the
 * clicked color. Colors are compared premultiplied, so see-through pixels count by how much
 * they show. Says whether anything changed.
 */
export function smartFill(
  target: Pixels,
  x: number,
  y: number,
  color: Rgba,
  options: FillOptions,
  sample: Pixels = target,
): boolean {
  const { width, height } = target;
  if (x < 0 || y < 0 || x >= width || y >= height) return false;
  const sd = sample.data;
  const td = target.data;
  const n = width * height;
  const seedAt = (y * width + x) * 4;
  const sa = sd[seedAt + 3]! / 255;
  const S = [sd[seedAt]! * sa, sd[seedAt + 1]! * sa, sd[seedAt + 2]! * sa, sd[seedAt + 3]!];
  const dist = (p: number) => {
    const a = sd[p + 3]! / 255;
    return Math.max(
      Math.abs(sd[p]! * a - S[0]!),
      Math.abs(sd[p + 1]! * a - S[1]!),
      Math.abs(sd[p + 2]! * a - S[2]!),
      Math.abs(sd[p + 3]! - S[3]!),
    );
  };
  const tolerance = Math.max(0, Math.min(255, options.tolerance));
  const region = new Uint8Array(n);
  const matches = (i: number) => !region[i] && dist(i * 4) <= tolerance;

  if (options.contiguous) {
    let stack = new Int32Array(256);
    let top = 0;
    const push = (i: number) => {
      if (top === stack.length) {
        const grown = new Int32Array(stack.length * 2);
        grown.set(stack);
        stack = grown;
      }
      stack[top++] = i;
    };
    push(y * width + x);
    while (top) {
      const i = stack[--top]!;
      if (region[i]) continue;
      const row = (i / width) | 0;
      const start = row * width;
      let l = i;
      while (l > start && matches(l - 1)) l--;
      let r = i;
      while (r < start + width - 1 && matches(r + 1)) r++;
      if (!matches(i) && !region[i]) continue;
      for (let k = l; k <= r; k++) region[k] = 1;
      for (const next of [row - 1, row + 1]) {
        if (next < 0 || next >= height) continue;
        let inRun = false;
        for (let k = l; k <= r; k++) {
          const j = k + (next - row) * width;
          const m = matches(j);
          if (m && !inRun) push(j);
          inRun = m;
        }
      }
    }
  } else for (let i = 0; i < n; i++) region[i] = dist(i * 4) <= tolerance ? 1 : 0;

  const same = sample === target;
  const seedColor = pixelAt(sample, x, y);
  const F = over(seedColor, color);
  const fa = F[3] / 255;
  const FP = [F[0] * fa, F[1] * fa, F[2] * fa, F[3]];
  let changed = false;
  const write = (p: number, next: Rgba) => {
    if (
      td[p] !== next[0] ||
      td[p + 1] !== next[1] ||
      td[p + 2] !== next[2] ||
      td[p + 3] !== next[3]
    )
      changed = true;
    td.set(next, p);
  };
  const edges: [number, number][] = [];
  if (options.antialias) {
    for (let i = 0; i < n; i++) {
      if (region[i]) continue;
      const px = i % width;
      const py = (i / width) | 0;
      let touches = false;
      let far = -1;
      let farDist = dist(i * 4);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = px + dx;
          const ny = py + dy;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = ny * width + nx;
          if (region[j]) touches = true;
          else {
            const d = dist(j * 4);
            if (d > farDist) {
              farDist = d;
              far = j;
            }
          }
        }
      if (!touches) continue;
      // How much of the clicked color is in this pixel: its place between that and the edge's color.
      const p = i * 4;
      const e = far < 0 ? p : far * 4;
      const pa = sd[p + 3]! / 255;
      const ea = sd[e + 3]! / 255;
      const P = [sd[p]! * pa, sd[p + 1]! * pa, sd[p + 2]! * pa, sd[p + 3]!];
      const E = [sd[e]! * ea, sd[e + 1]! * ea, sd[e + 2]! * ea, sd[e + 3]!];
      let dot = 0;
      let len = 0;
      for (let c = 0; c < 4; c++) {
        dot += (P[c]! - S[c]!) * (E[c]! - S[c]!);
        len += (E[c]! - S[c]!) ** 2;
      }
      const cover = len ? 1 - Math.max(0, Math.min(1, dot / len)) : 0;
      if (cover > 0.02) edges.push([i, cover]);
    }
  }
  for (let i = 0; i < n; i++) {
    if (!region[i]) continue;
    const p = i * 4;
    write(p, over([td[p]!, td[p + 1]!, td[p + 2]!, td[p + 3]!], color));
  }
  for (const [i, cover] of edges) {
    const p = i * 4;
    const under: Rgba = [td[p]!, td[p + 1]!, td[p + 2]!, td[p + 3]!];
    if (!same) {
      write(p, over(under, [color[0], color[1], color[2], Math.round(color[3] * cover)]));
      continue;
    }
    // Swaps the clicked color's share of the pixel for the fill, keeping the edge's own share.
    const ua = under[3] / 255;
    const out = [0, 1, 2, 3].map(
      (c) => (c < 3 ? under[c]! * ua : under[3]) + cover * (FP[c]! - S[c]!),
    );
    const a = Math.max(0, Math.min(255, out[3]!));
    write(
      p,
      a < 0.5
        ? TRANSPARENT
        : [
            Math.round(Math.max(0, Math.min(255, (out[0]! * 255) / a))),
            Math.round(Math.max(0, Math.min(255, (out[1]! * 255) / a))),
            Math.round(Math.max(0, Math.min(255, (out[2]! * 255) / a))),
            Math.round(a),
          ],
    );
  }
  return changed;
}

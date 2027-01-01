import { encodePng } from "../png.ts";
import type { Pixels } from "../sheetCutter.ts";

// Icons are made from one square picture of this size, with no canvas, so the tests can run it.
export const ICON_SIZE = 1024;

type Rgb = [number, number, number];

const blank = (size: number): Pixels => ({
  width: size,
  height: size,
  data: new Uint8ClampedArray(size * size * 4),
});

export const rgbOf = (hex: string): Rgb => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

const luminance = ([r, g, b]: Rgb) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
export const textOn = (hex: string) => (luminance(rgbOf(hex)) > 0.6 ? "#111111" : "#ffffff");

/** Each new pixel is the average of the old ones under it, weighted by how solid they are. */
export function resized(px: Pixels, size: number): Pixels {
  if (px.width === size && px.height === size) return px;
  const out = blank(size);
  const sx = px.width / size;
  const sy = px.height / size;
  for (let y = 0; y < size; y++) {
    const y0 = y * sy;
    const y1 = y0 + sy;
    for (let x = 0; x < size; x++) {
      const x0 = x * sx;
      const x1 = x0 + sx;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let area = 0;
      for (let v = Math.floor(y0); v < y1 && v < px.height; v++) {
        const h = Math.min(v + 1, y1) - Math.max(v, y0);
        for (let u = Math.floor(x0); u < x1 && u < px.width; u++) {
          const part = h * (Math.min(u + 1, x1) - Math.max(u, x0));
          const i = (v * px.width + u) * 4;
          const alpha = px.data[i + 3]! * part;
          r += px.data[i]! * alpha;
          g += px.data[i + 1]! * alpha;
          b += px.data[i + 2]! * alpha;
          a += alpha;
          area += part;
        }
      }
      const i = (y * size + x) * 4;
      if (a > 0) {
        out.data[i] = r / a;
        out.data[i + 1] = g / a;
        out.data[i + 2] = b / a;
        out.data[i + 3] = a / area;
      }
    }
  }
  return out;
}

function blend(px: Pixels, x: number, y: number, [r, g, b]: Rgb, alpha: number) {
  if (alpha <= 0) return;
  const i = (y * px.width + x) * 4;
  const under = px.data[i + 3]! / 255;
  const a = alpha + under * (1 - alpha);
  const mix = (over: number, at: number) => (over * alpha + px.data[at]! * under * (1 - alpha)) / a;
  px.data[i] = mix(r, i);
  px.data[i + 1] = mix(g, i + 1);
  px.data[i + 2] = mix(b, i + 2);
  px.data[i + 3] = a * 255;
}

/** How much of a pixel is inside a rounded square with sides `half` from the middle. */
function roundedCover(x: number, y: number, middle: number, half: number, radius: number) {
  const dx = Math.max(0, Math.abs(x + 0.5 - middle) - (half - radius));
  const dy = Math.max(0, Math.abs(y + 0.5 - middle) - (half - radius));
  return Math.min(1, Math.max(0, radius - Math.hypot(dx, dy) + 0.5));
}

/** The picture at `scale` of its size, in the middle, over `color` if there is one. */
export function framed(px: Pixels, size: number, scale: number, color?: string): Pixels {
  const out = blank(size);
  if (color) {
    const [r, g, b] = rgbOf(color);
    for (let i = 0; i < out.data.length; i += 4) out.data.set([r, g, b, 255], i);
  }
  const inner = Math.round(size * scale);
  const small = resized(px, inner);
  const at = Math.floor((size - inner) / 2);
  for (let y = 0; y < inner; y++)
    for (let x = 0; x < inner; x++) {
      const i = (y * inner + x) * 4;
      blend(
        out,
        at + x,
        at + y,
        [small.data[i]!, small.data[i + 1]!, small.data[i + 2]!],
        small.data[i + 3]! / 255,
      );
    }
  return out;
}

const DEFAULT_COLOR = "#3b6cf6";

/** The icon of a project without one: a play sign for a game, a page for an app. */
export function defaultIcon(game: boolean, color = "", size = ICON_SIZE): Pixels {
  const px = blank(size);
  const back = rgbOf(color || DEFAULT_COLOR);
  const front = rgbOf(textOn(color || DEFAULT_COLOR));
  const middle = size / 2;
  const unit = size / 1024;
  const bars = [
    [-120, 200],
    [0, 200],
    [120, 0],
  ] as const;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      blend(px, x, y, back, roundedCover(x, y, middle, middle, 220 * unit));
      const dx = (x + 0.5 - middle) / unit;
      const dy = (y + 0.5 - middle) / unit;
      if (game) {
        // A triangle pointing right with its corners rounded by 40.
        const edge = Math.max(-110 - dx, (dx - 170) * 0.5 + Math.abs(dy) * 0.866);
        blend(px, x, y, front, Math.min(1, Math.max(0, (40 - Math.max(0, edge)) * unit + 0.5)));
      } else
        for (const [top, right] of bars) {
          const nx = Math.max(-200 - dx, dx - right, 0);
          const cover = 34 - Math.hypot(nx, dy - top);
          blend(px, x, y, front, Math.min(1, Math.max(0, cover * unit + 0.5)));
        }
    }
  return px;
}

/** macOS doesn't shape icons on its own everywhere, so a full square gets its margin and corners. */
export function macIcon(px: Pixels): Pixels {
  const last = px.width - 1;
  const corners = [
    [0, 0],
    [last, 0],
    [0, last],
    [last, last],
  ] as const;
  const solid = corners.every(([x, y]) => px.data[(y * px.width + x) * 4 + 3] === 255);
  const out = framed(px, ICON_SIZE, 0.805);
  if (!solid) return out;
  for (let y = 0; y < ICON_SIZE; y++)
    for (let x = 0; x < ICON_SIZE; x++)
      out.data[(y * ICON_SIZE + x) * 4 + 3]! *= roundedCover(x, y, ICON_SIZE / 2, 412, 185);
  return out;
}

export const pngOf = (px: Pixels, size: number) => encodePng(resized(px, size));

const joined = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

/** A Windows icon with a PNG for each size. The first is the one Tauri gives the window. */
export async function icoOf(px: Pixels, sizes = [32, 16, 24, 48, 64, 256]) {
  const images = await Promise.all(sizes.map((size) => pngOf(px, size)));
  const head = new Uint8Array(6 + 16 * sizes.length);
  const view = new DataView(head.buffer);
  view.setUint16(2, 1, true);
  view.setUint16(4, sizes.length, true);
  let offset = head.length;
  sizes.forEach((size, i) => {
    const at = 6 + i * 16;
    // 0 means 256.
    head[at] = size % 256;
    head[at + 1] = size % 256;
    view.setUint16(at + 4, 1, true);
    view.setUint16(at + 6, 32, true);
    view.setUint32(at + 8, images[i]!.length, true);
    view.setUint32(at + 12, offset, true);
    offset += images[i]!.length;
  });
  return joined([head, ...images]);
}

const ICNS: [type: string, size: number][] = [
  ["ic11", 32],
  ["ic12", 64],
  ["ic07", 128],
  ["ic13", 256],
  ["ic08", 256],
  ["ic14", 512],
  ["ic09", 512],
  ["ic10", 1024],
];

/** A macOS icon with a PNG for each size. */
export async function icnsOf(px: Pixels) {
  const sizes = new Map<number, Uint8Array>();
  for (const [, size] of ICNS) if (!sizes.has(size)) sizes.set(size, await pngOf(px, size));
  const block = (type: string, data: Uint8Array) => {
    const head = new Uint8Array(8);
    for (let i = 0; i < 4; i++) head[i] = type.charCodeAt(i);
    new DataView(head.buffer).setUint32(4, data.length + 8);
    return joined([head, data]);
  };
  return block("icns", joined(ICNS.map(([type, size]) => block(type, sizes.get(size)!))));
}

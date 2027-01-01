import { composite, hexOf, type Rgba } from "../../../project/paint.ts";
import { makePixels, type Pixels } from "../../../project/sheetCutter.ts";
import { clipBox, type Box } from "@sprocket/ui/lib/canvas-box";

/** One part of the picture with its layers laid over each other, so a stroke draws only what it touched. */
export function compositePart(layers: Pixels[], part: Box): Pixels {
  const pieces = layers.map((layer) => {
    const piece = makePixels(part.w, part.h);
    for (let row = 0; row < part.h; row++) {
      const from = ((part.y + row) * layer.width + part.x) * 4;
      piece.data.set(layer.data.subarray(from, from + part.w * 4), row * part.w * 4);
    }
    return piece;
  });
  return pieces.length === 1 ? pieces[0]! : composite(pieces, part.w, part.h);
}

/** Draws what changed: the whole picture, or only `part` of it. */
export function drawLayers(canvas: HTMLCanvasElement, layers: Pixels[], size: Pixels, part?: Box) {
  const { width, height } = size;
  const whole = canvas.width !== width || canvas.height !== height || !part;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const box = whole ? { x: 0, y: 0, w: width, h: height } : clipBox(part, width, height);
  if (!box) return;
  const { data } = layers.length ? compositePart(layers, box) : makePixels(box.w, box.h);
  canvas
    .getContext("2d")!
    .putImageData(new ImageData(new Uint8ClampedArray(data), box.w, box.h), box.x, box.y);
}

/** The pixels at another size, each one kept sharp, and mirrored when a side was dragged past the other. */
export function scaledPixels(
  from: Pixels,
  width: number,
  height: number,
  mirror: { across?: boolean; down?: boolean } = {},
): Pixels {
  const out = makePixels(width, height);
  const source = new Uint32Array(from.data.buffer, from.data.byteOffset, from.width * from.height);
  const target = new Uint32Array(out.data.buffer);
  for (let y = 0; y < height; y++) {
    const sy = Math.floor(((mirror.down ? height - 1 - y : y) * from.height) / height);
    for (let x = 0; x < width; x++) {
      const sx = Math.floor(((mirror.across ? width - 1 - x : x) * from.width) / width);
      target[y * width + x] = source[sy * from.width + sx]!;
    }
  }
  return out;
}

const SAMPLES = 1 << 17;

/** The colors a picture uses most, most used first. Big pictures are sampled. */
export function colorsOf(px: Pixels, limit: number): string[] {
  const all = px.width * px.height;
  const every = Math.max(1, Math.floor(all / SAMPLES));
  const counts = new Map<number, number>();
  const { data } = px;
  for (let i = 0; i < all; i += every) {
    const p = i * 4;
    if (!data[p + 3]) continue;
    const key = data[p]! * 0x1000000 + data[p + 1]! * 0x10000 + data[p + 2]! * 0x100 + data[p + 3]!;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([key]) => {
      const color: Rgba = [
        Math.floor(key / 0x1000000),
        Math.floor(key / 0x10000) % 256,
        Math.floor(key / 0x100) % 256,
        key % 256,
      ];
      return hexOf(color);
    });
}

/** The pixels turned a quarter clockwise. */
export function rotated(px: Pixels): Pixels {
  const out = makePixels(px.height, px.width);
  const source = new Uint32Array(px.data.buffer, px.data.byteOffset, px.width * px.height);
  const target = new Uint32Array(out.data.buffer);
  for (let y = 0; y < px.height; y++)
    for (let x = 0; x < px.width; x++)
      target[x * out.width + (px.height - 1 - y)] = source[y * px.width + x]!;
  return out;
}

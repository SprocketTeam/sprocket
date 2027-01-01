import type { Pixels } from "./sheetCutter.ts";

// PNG written and read here byte for byte: a canvas stores premultiplied alpha, so every
// putImageData, toBlob, drawImage and getImageData trip rounds see-through pixels' colors a little.

export interface PngLayer {
  id: string;
  name: string;
  visible: boolean;
  pixels: Pixels;
}

export interface LayerStack {
  layers: PngLayer[];
  active: string;
}

export interface PngImage {
  pixels: Pixels;
  /** The paint layers, when the file was saved by the sprite editor with more than one. */
  stack?: LayerStack;
}

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
// Ancillary, private and safe to copy: other readers skip it.
const LAYERS_CHUNK = "spLy";
const MAX_LAYERS = 64;
const MAX_SIDE = 8192;
const LAYER_ID = /^[\w-]{1,64}$/;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array, start = 0, end = bytes.length) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
const deflate = (data: Uint8Array) => pipe(data, new CompressionStream("deflate"));
const inflate = (data: Uint8Array) => pipe(data, new DecompressionStream("deflate"));

function chunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
  return out;
}

const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** Each row with the filter that leaves the smallest numbers, the usual guess at what packs best. */
function filterRows(data: Uint8ClampedArray, width: number, height: number) {
  const stride = width * 4;
  const out = new Uint8Array((stride + 1) * height);
  const trial = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    const prev = row - stride;
    let bestCost = Infinity;
    for (let f = 0; f < 5; f++) {
      let cost = 0;
      for (let i = 0; i < stride; i++) {
        const x = data[row + i]!;
        const a = i >= 4 ? data[row + i - 4]! : 0;
        const b = y > 0 ? data[prev + i]! : 0;
        const c = y > 0 && i >= 4 ? data[prev + i - 4]! : 0;
        const v =
          f === 0
            ? x
            : f === 1
              ? x - a
              : f === 2
                ? x - b
                : f === 3
                  ? x - ((a + b) >> 1)
                  : x - paeth(a, b, c);
        const byte = v & 0xff;
        trial[i] = byte;
        cost += byte < 128 ? byte : 256 - byte;
      }
      if (cost < bestCost) {
        bestCost = cost;
        out[y * (stride + 1)] = f;
        out.set(trial, y * (stride + 1) + 1);
      }
    }
  }
  return out;
}

const utf8 = new TextEncoder();

async function layersChunk(stack: LayerStack, width: number, height: number) {
  const header = utf8.encode(
    JSON.stringify({
      v: 1,
      active: stack.active,
      layers: stack.layers.map(({ id, name, visible }) => ({ id, name, visible })),
    }),
  );
  const size = width * height * 4;
  const raw = new Uint8Array(header.length + 1 + size * stack.layers.length);
  raw.set(header, 0);
  stack.layers.forEach((layer, i) => raw.set(layer.pixels.data, header.length + 1 + i * size));
  return chunk(LAYERS_CHUNK, await deflate(raw));
}

/** RGBA pixels as an 8-bit PNG, tagged sRGB; a layer stack rides along for the sprite editor. */
export async function encodePng(px: Pixels, stack?: LayerStack): Promise<Uint8Array> {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, px.width);
  view.setUint32(4, px.height);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const parts = [
    new Uint8Array(SIGNATURE),
    chunk("IHDR", ihdr),
    chunk("sRGB", new Uint8Array([0])),
    ...(stack ? [await layersChunk(stack, px.width, px.height)] : []),
    chunk("IDAT", await deflate(filterRows(px.data, px.width, px.height))),
    chunk("IEND", new Uint8Array()),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function unfilter(raw: Uint8Array, height: number, stride: number, bpp: number) {
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]!;
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[src + i]!;
      const a = i >= bpp ? out[row + i - bpp]! : 0;
      const b = y > 0 ? out[row - stride + i]! : 0;
      const c = y > 0 && i >= bpp ? out[row - stride + i - bpp]! : 0;
      out[row + i] =
        f === 0
          ? x
          : f === 1
            ? x + a
            : f === 2
              ? x + b
              : f === 3
                ? x + ((a + b) >> 1)
                : f === 4
                  ? x + paeth(a, b, c)
                  : x;
    }
  }
  return out;
}

async function readLayers(data: Uint8Array, width: number, height: number) {
  try {
    const raw = await inflate(data);
    const end = raw.indexOf(0);
    if (end < 0) return undefined;
    const head = JSON.parse(new TextDecoder().decode(raw.subarray(0, end))) as {
      active?: unknown;
      layers?: unknown;
    };
    if (!Array.isArray(head.layers) || !head.layers.length || head.layers.length > MAX_LAYERS)
      return undefined;
    const size = width * height * 4;
    if (raw.length !== end + 1 + size * head.layers.length) return undefined;
    const seen = new Set<string>();
    const layers: PngLayer[] = [];
    for (const [i, l] of (head.layers as Record<string, unknown>[]).entries()) {
      const id = typeof l?.id === "string" && LAYER_ID.test(l.id) && !seen.has(l.id) ? l.id : null;
      if (!id) return undefined;
      seen.add(id);
      const start = end + 1 + i * size;
      layers.push({
        id,
        name: typeof l.name === "string" ? l.name.slice(0, 100) : `Layer ${i + 1}`,
        visible: l.visible !== false,
        pixels: { width, height, data: new Uint8ClampedArray(raw.subarray(start, start + size)) },
      });
    }
    const active =
      typeof head.active === "string" && seen.has(head.active) ? head.active : layers[0]!.id;
    return { layers, active };
  } catch {
    return undefined;
  }
}

/**
 * The PNG's pixels exactly as stored, or null for what this doesn't read (interlaced, broken):
 * those go through the browser instead.
 */
export async function decodePng(bytes: Uint8Array): Promise<PngImage | null> {
  if (bytes.length < 8 || SIGNATURE.some((b, i) => bytes[i] !== b)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0;
  let height = 0;
  let depth = 0;
  let type = -1;
  let palette: Uint8Array | null = null;
  let transparency: Uint8Array | null = null;
  let layerData: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  let at = 8;
  while (at + 12 <= bytes.length) {
    const length = view.getUint32(at);
    const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const data = bytes.subarray(at + 8, at + 8 + length);
    if (data.length !== length) return null;
    if (name === "IHDR") {
      width = view.getUint32(at + 8);
      height = view.getUint32(at + 12);
      depth = data[8]!;
      type = data[9]!;
      if (data[12] !== 0) return null;
    } else if (name === "PLTE") palette = data;
    else if (name === "tRNS") transparency = data;
    else if (name === "IDAT") idat.push(data);
    else if (name === LAYERS_CHUNK) layerData = data;
    else if (name === "IEND") break;
    at += 12 + length;
  }
  const channels = CHANNELS[type];
  if (!channels || !width || !height || width > MAX_SIDE || height > MAX_SIDE) return null;
  if (![1, 2, 4, 8, 16].includes(depth) || (type === 3 && !palette)) return null;
  const joined = new Uint8Array(idat.reduce((n, d) => n + d.length, 0));
  let o = 0;
  for (const d of idat) {
    joined.set(d, o);
    o += d.length;
  }
  let raw: Uint8Array;
  try {
    raw = await inflate(joined);
  } catch {
    return null;
  }
  const bits = channels * depth;
  const stride = Math.ceil((width * bits) / 8);
  if (raw.length < (stride + 1) * height) return null;
  const rows = unfilter(raw, height, stride, Math.max(1, bits >> 3));
  const out = new Uint8ClampedArray(width * height * 4);
  const sample = (row: number, index: number) => {
    if (depth === 8) return rows[row + index]!;
    if (depth === 16) return rows[row + index * 2]!;
    const bit = index * depth;
    return (rows[row + (bit >> 3)]! >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
  };
  const scale = depth < 8 && type !== 3 ? 255 / ((1 << depth) - 1) : 1;
  const grayKey =
    type === 0 && depth <= 8 && transparency && transparency.length >= 2
      ? (transparency[0]! << 8) | transparency[1]!
      : -1;
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      if (type === 6) {
        for (let c = 0; c < 4; c++) out[p + c] = sample(row, x * 4 + c);
      } else if (type === 2) {
        const r = sample(row, x * 3);
        const g = sample(row, x * 3 + 1);
        const b = sample(row, x * 3 + 2);
        const clear =
          depth === 8 &&
          transparency?.length === 6 &&
          r === transparency[1] &&
          g === transparency[3] &&
          b === transparency[5];
        out.set([r, g, b, clear ? 0 : 255], p);
      } else if (type === 3) {
        const i = sample(row, x);
        out.set([palette![i * 3] ?? 0, palette![i * 3 + 1] ?? 0, palette![i * 3 + 2] ?? 0], p);
        out[p + 3] = transparency && i < transparency.length ? transparency[i]! : 255;
      } else {
        const v = sample(row, x * channels);
        const g = Math.round(v * scale);
        const a = type === 4 ? sample(row, x * 2 + 1) : v === grayKey ? 0 : 255;
        out.set([g, g, g, a], p);
      }
    }
  }
  const pixels = { width, height, data: out };
  const stack = layerData ? await readLayers(layerData, width, height) : undefined;
  return stack ? { pixels, stack } : { pixels };
}

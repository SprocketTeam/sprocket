export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const NAMES = `aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000000 blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00 chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f darkturquoise 00ced1 darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 dodgerblue 1e90ff firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc ghostwhite f8f8ff gold ffd700 goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 honeydew f0fff0 hotpink ff69b4 indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3 lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa lightslategray 778899 lightslategrey 778899 lightsteelblue b0c4de lightyellow ffffe0 lime 00ff00 limegreen 32cd32 linen faf0e6 magenta ff00ff maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid da70d6 palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080 rebeccapurple 663399 red ff0000 rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 violet ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5 yellow ffff00 yellowgreen 9acd32`;

export const namedColors: ReadonlyMap<string, string> = new Map(
  NAMES.split(" ").flatMap((w, i, all) =>
    i % 2 === 0 ? [[w, all[i + 1]!] as [string, string]] : [],
  ),
);

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const round2 = (n: number) => Number(n.toFixed(2));

function fromHex(hex: string): Rgba {
  const full = hex.length <= 4 ? hex.replace(/./g, "$&$&") : hex;
  const n = (i: number) => Number.parseInt(full.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: full.length === 8 ? round2(n(6) / 255) : 1 };
}

function hslToRgb(h: number, s: number, l: number, a: number): Rgba {
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const c = sn * Math.min(ln, 1 - ln);
  const f = (n: number) => (ln - c * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))) * 255;
  return { r: f(0), g: f(8), b: f(4), a };
}

const NUM = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?`;
const NUM_RE = new RegExp(`^(${NUM})(%|deg|grad|rad|turn)?$`, "i");

interface Value {
  n: number;
  unit: string;
}

function value(token: string): Value | null {
  const m = NUM_RE.exec(token);
  return m ? { n: Number(m[1]), unit: (m[2] ?? "").toLowerCase() } : null;
}

// rgb()/hsl() in the comma form and the space/slash form, with an optional alpha
function args(inner: string): Value[] | null {
  const comma = inner.includes(",");
  const [main, alpha, ...extra] = comma ? [inner] : inner.split("/");
  if (extra.length) return null;
  const parts = comma ? inner.split(",").map((s) => s.trim()) : main!.trim().split(/\s+/);
  if (!comma && alpha !== undefined) parts.push(alpha.trim());
  if (parts.length !== 3 && parts.length !== 4) return null;
  const values = parts.map(value).filter((v) => v !== null);
  return values.length === parts.length ? values : null;
}

function alphaOf(v?: Value) {
  if (!v) return 1;
  if (v.unit && v.unit !== "%") return null;
  return round2(clamp(v.unit === "%" ? v.n / 100 : v.n, 0, 1));
}

function channel(v: Value) {
  if (v.unit && v.unit !== "%") return null;
  return clamp(v.unit === "%" ? (v.n / 100) * 255 : v.n, 0, 255);
}

function hue(v: Value) {
  const deg = { "": 1, deg: 1, grad: 0.9, rad: 180 / Math.PI, turn: 360 }[v.unit];
  if (deg === undefined) return null;
  return (((v.n * deg) % 360) + 360) % 360;
}

function functional(text: string): Rgba | null {
  const m = /^(rgba?|hsla?)\(\s*(.*?)\s*\)$/i.exec(text);
  if (!m) return null;
  const v = args(m[2]!);
  if (!v) return null;
  const a = alphaOf(v[3]);
  if (a === null) return null;
  if (m[1]!.toLowerCase().startsWith("rgb")) {
    const [r, g, b] = [channel(v[0]!), channel(v[1]!), channel(v[2]!)];
    return r === null || g === null || b === null ? null : { r, g, b, a };
  }
  const h = hue(v[0]!);
  if (h === null || v[1]!.unit === "deg" || v[2]!.unit === "deg") return null;
  return hslToRgb(h, v[1]!.n, v[2]!.n, a);
}

function browserColor(text: string): Rgba | null {
  if (typeof document === "undefined" || typeof CSS === "undefined") return null;
  if (!CSS.supports("color", text)) return null;
  try {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#000";
    ctx.fillStyle = text;
    const resolved = ctx.fillStyle;
    // A value that resolves back to something we can't read (color(), lab()) isn't parsed again
    return resolved === text ? null : parseCssColor(resolved, false);
  } catch {
    return null;
  }
}

// Every color CSS accepts: names, hex (with alpha), rgb(), hsl(); the browser covers the rest
export function parseCssColor(value: string, useBrowser = true): Rgba | null {
  const text = value.trim();
  if (!text) return null;
  const hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(text)?.[1];
  if (hex) return fromHex(hex);
  const lower = text.toLowerCase();
  if (lower === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  const named = namedColors.get(lower);
  if (named) return fromHex(named);
  const fn = functional(text);
  if (fn) return fn;
  return useBrowser ? browserColor(text) : null;
}

import { cleanSvg, parseXml, type XNode } from "@sprocket/safety/svg";
import { parseCssColor } from "@sprocket/ui/lib/css-color";
import { hexOf, rgbaOf } from "./paint.ts";
import {
  boundsOf,
  escapeXml,
  FONTS,
  MAX_SIDE,
  mapSegments,
  type Font,
  type Gradient,
  type GradientStop,
  type Segment,
  type Shape,
  type ShapeGroup,
  type VectorDoc,
} from "./vector.ts";
import { treeOf, withTree, type VectorNode } from "./vectorGroups.ts";

// Any SVG turned into the vector editor's shapes. What has no shape of its own (filters, masks,
// patterns, markers) is kept as it was, drawn as an SVG image in its place.

const localName = (tag: string) => tag.slice(tag.indexOf(":") + 1);

/** An element and its children back as XML. `cleanSvg` still has to run on it. */
function xmlOf(node: XNode | string): string {
  if (typeof node === "string") return escapeXml(node);
  const at = Object.entries(node.attrs)
    .map(([k, v]) => ` ${k}="${escapeXml(v)}"`)
    .join("");
  if (!node.children.length) return `<${node.tag}${at}/>`;
  return `<${node.tag}${at}>${node.children.map(xmlOf).join("")}</${node.tag}>`;
}

// 2D affine matrices as [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f.
export type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

const apply = (m: Matrix, x: number, y: number): [number, number] => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];

const NUMBER = /[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi;
const numbers = (text: string) => (text.match(NUMBER) ?? []).map(Number);

export function parseTransform(text: string | undefined): Matrix {
  let m = IDENTITY;
  if (!text) return m;
  for (const [, name, args] of text.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const n = numbers(args!);
    const rad = ((n[0] ?? 0) * Math.PI) / 180;
    let t: Matrix | null = null;
    if (name === "matrix" && n.length === 6) t = n as Matrix;
    else if (name === "translate") t = [1, 0, 0, 1, n[0] ?? 0, n[1] ?? 0];
    else if (name === "scale") t = [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0];
    else if (name === "rotate") {
      const [cx, cy] = [n[1] ?? 0, n[2] ?? 0];
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      t = multiply(multiply([1, 0, 0, 1, cx, cy], [cos, sin, -sin, cos, 0, 0]), [
        1,
        0,
        0,
        1,
        -cx,
        -cy,
      ]);
    } else if (name === "skewX") t = [1, 0, Math.tan(rad), 1, 0, 0];
    else if (name === "skewY") t = [1, Math.tan(rad), 0, 1, 0, 0];
    if (t) m = multiply(m, t);
  }
  return m;
}

/** Arc to cubic Béziers, after the SVG spec's implementation notes (F.6.5 and F.6.6). */
function arcToCubics(
  x1: number,
  y1: number,
  rx: number,
  ry: number,
  angle: number,
  large: boolean,
  sweep: boolean,
  x2: number,
  y2: number,
): number[][] {
  if (!rx || !ry) return [[x1, y1, x2, y2, x2, y2]];
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const phi = (angle * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const xp = cos * dx + sin * dy;
  const yp = -sin * dx + cos * dy;
  const lambda = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp;
  const den = rx * rx * yp * yp + ry * ry * xp * xp;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (k * rx * yp) / ry;
  const cyp = (-k * ry * xp) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const angleOf = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const t1 = angleOf(1, 0, (xp - cxp) / rx, (yp - cyp) / ry);
  let dt = angleOf((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  const parts = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2)));
  const step = dt / parts;
  const alpha = (4 / 3) * Math.tan(step / 4);
  const point = (t: number): [number, number] => [
    cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin,
    cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos,
  ];
  const deriv = (t: number): [number, number] => [
    -rx * Math.sin(t) * cos - ry * Math.cos(t) * sin,
    -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos,
  ];
  const out: number[][] = [];
  for (let i = 0; i < parts; i++) {
    const a = t1 + i * step;
    const b = a + step;
    const [p0x, p0y] = point(a);
    const [p3x, p3y] = i === parts - 1 ? [x2, y2] : point(b);
    const [d0x, d0y] = deriv(a);
    const [d3x, d3y] = deriv(b);
    out.push([
      p0x + alpha * d0x,
      p0y + alpha * d0y,
      p3x - alpha * d3x,
      p3y - alpha * d3y,
      p3x,
      p3y,
    ]);
  }
  return out;
}

/** Path data as absolute moves, lines, quadratic and cubic curves. */
export function parsePathData(d: string): Segment[] {
  const out: Segment[] = [];
  let i = 0;
  const skip = () => {
    while (i < d.length && /[\s,]/.test(d[i]!)) i++;
  };
  const NUM = /[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/y;
  const readNumber = (): number | null => {
    skip();
    NUM.lastIndex = i;
    const m = NUM.exec(d);
    if (!m) return null;
    i = NUM.lastIndex;
    return Number(m[0]);
  };
  const readFlag = (): boolean | null => {
    skip();
    const c = d[i];
    if (c !== "0" && c !== "1") return null;
    i++;
    return c === "1";
  };
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  // The last control point, for S and T's reflections.
  let ctrl: [number, number] | null = null;
  let command = "";
  while (i < d.length) {
    skip();
    if (i >= d.length) break;
    if (/[a-z]/i.test(d[i]!)) command = d[i++]!;
    else if (!command || command === "Z" || command === "z") break;
    const rel = command === command.toLowerCase();
    const C = command.toUpperCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    const read = (count: number) => {
      const n: number[] = [];
      for (let k = 0; k < count; k++) {
        const v = readNumber();
        if (v === null) return null;
        n.push(v);
      }
      return n;
    };
    if (C === "Z") {
      out.push(["Z"]);
      [x, y] = [startX, startY];
      ctrl = null;
      continue;
    }
    if (C === "M" || C === "L" || C === "T") {
      const n = read(2);
      if (!n) break;
      const px = n[0]! + ox;
      const py = n[1]! + oy;
      if (C === "M") {
        out.push(["M", px, py]);
        [startX, startY] = [px, py];
        // Pairs after a move are lines.
        command = rel ? "l" : "L";
        ctrl = null;
      } else if (C === "L") {
        out.push(["L", px, py]);
        ctrl = null;
      } else {
        const prev = out.at(-1);
        const reflected: [number, number] =
          prev?.[0] === "Q" && ctrl ? [2 * x - ctrl[0], 2 * y - ctrl[1]] : [x, y];
        const [qx, qy] = reflected;
        out.push(["Q", qx, qy, px, py]);
        ctrl = [qx, qy];
      }
      [x, y] = [px, py];
    } else if (C === "H" || C === "V") {
      const v = readNumber();
      if (v === null) break;
      if (C === "H") x = v + ox;
      else y = v + oy;
      out.push(["L", x, y]);
      ctrl = null;
    } else if (C === "C") {
      const n = read(6);
      if (!n) break;
      const seg: Segment = [
        "C",
        n[0]! + ox,
        n[1]! + oy,
        n[2]! + ox,
        n[3]! + oy,
        n[4]! + ox,
        n[5]! + oy,
      ];
      out.push(seg);
      ctrl = [seg[3], seg[4]];
      [x, y] = [seg[5], seg[6]];
    } else if (C === "S") {
      const n = read(4);
      if (!n) break;
      const prev = out.at(-1);
      const [c1x, c1y]: [number, number] =
        prev?.[0] === "C" && ctrl ? [2 * x - ctrl[0], 2 * y - ctrl[1]] : [x, y];
      const seg: Segment = ["C", c1x, c1y, n[0]! + ox, n[1]! + oy, n[2]! + ox, n[3]! + oy];
      out.push(seg);
      ctrl = [seg[3], seg[4]];
      [x, y] = [seg[5], seg[6]];
    } else if (C === "Q") {
      const n = read(4);
      if (!n) break;
      const seg: Segment = ["Q", n[0]! + ox, n[1]! + oy, n[2]! + ox, n[3]! + oy];
      out.push(seg);
      ctrl = [seg[1], seg[2]];
      [x, y] = [seg[3], seg[4]];
    } else if (C === "A") {
      const r = read(3);
      const large = readFlag();
      const sweep = readFlag();
      const end = read(2);
      if (!r || large === null || sweep === null || !end) break;
      const ex = end[0]! + ox;
      const ey = end[1]! + oy;
      for (const c of arcToCubics(x, y, r[0]!, r[1]!, r[2]!, large, sweep, ex, ey))
        out.push(["C", c[0]!, c[1]!, c[2]!, c[3]!, c[4]!, c[5]!]);
      [x, y] = [ex, ey];
      ctrl = null;
    } else break;
    if (!out.length || out[0]![0] !== "M") return [];
  }
  return out;
}

// Properties children take from their parents.
const INHERITED = [
  "fill",
  "fill-opacity",
  "fill-rule",
  "stroke",
  "stroke-opacity",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "visibility",
  "color",
] as const;
const OWN = [
  "opacity",
  "display",
  "clip-path",
  "mask",
  "filter",
  "marker-start",
  "marker-mid",
  "marker-end",
];
const PROPERTIES = new Set<string>([...INHERITED, ...OWN, "stop-color", "stop-opacity"]);

type Style = Record<string, string>;

interface Rule {
  match: (node: XNode) => boolean;
  style: Style;
}

const declarations = (text: string): Style =>
  Object.fromEntries(
    text
      .split(";")
      .map((d) => d.split(":"))
      .filter((p) => p.length >= 2)
      .map(([k, ...v]) => [
        k!.trim().toLowerCase(),
        v
          .join(":")
          .replace(/!important/i, "")
          .trim(),
      ]),
  );

function selectorMatcher(selector: string): ((node: XNode) => boolean) | null {
  const m = /^([\w-]*)((?:[.#][\w-]+)*)$/.exec(selector.trim());
  if (!m) return null;
  const [, tag, rest] = m;
  const classes = [...rest!.matchAll(/\.([\w-]+)/g)].map((c) => c[1]!);
  const id = /#([\w-]+)/.exec(rest!)?.[1];
  return (node) => {
    if (tag && tag !== "*" && localName(node.tag) !== tag) return false;
    if (id && node.attrs.id !== id) return false;
    const own = (node.attrs.class ?? "").split(/\s+/);
    return classes.every((c) => own.includes(c));
  };
}

/** Simple style sheets: tag, class and id selectors, in order. */
function readRules(text: string): Rule[] {
  const rules: Rule[] = [];
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, selectors, body] of clean.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const style = declarations(body!);
    for (const sel of selectors!.split(",")) {
      const match = selectorMatcher(sel);
      if (match) rules.push({ match, style });
    }
  }
  return rules;
}

function length(value: string | undefined, fallback: number, relative = 0): number {
  if (value === undefined) return fallback;
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n)) return fallback;
  if (value.trim().endsWith("%")) return (n / 100) * relative;
  if (value.endsWith("pt")) return n * (4 / 3);
  if (value.endsWith("em")) return n * 16;
  return n;
}

const fraction = (value: string | undefined, fallback: number) => {
  if (value === undefined) return fallback;
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n)) return fallback;
  return value.trim().endsWith("%") ? n / 100 : n;
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const r3 = (n: number) => Math.round(n * 1000) / 1000;

function colorHex(value: string, alpha: number, current: string): string | null {
  const v = value.trim().toLowerCase();
  if (v === "none" || v === "transparent") return "none";
  const parsed = parseCssColor(v === "currentcolor" ? current : v);
  if (!parsed) return null;
  const rgba = rgbaOf(parsed);
  rgba[3] = Math.round(rgba[3] * clamp01(alpha));
  return hexOf(rgba);
}

const FONT_OF = (family: string | undefined): Font => {
  const f = (family ?? "").toLowerCase();
  if (f.includes("mono") || f.includes("courier")) return "monospace";
  if (f.includes("cursive") || f.includes("comic")) return "cursive";
  if (f.includes("system-ui")) return "system-ui";
  if (f.includes("serif") && !f.includes("sans")) return "serif";
  if (/times|georgia|garamond/.test(f)) return "serif";
  return FONTS[0];
};

type Box = { x: number; y: number; w: number; h: number };

interface Context {
  ids: Map<string, XNode>;
  rules: Rule[];
  makeId: () => string;
  width: number;
  height: number;
  keep: string;
  shapes: Shape[];
  groups: ShapeGroup[];
  /** The group whose children are being read. */
  group?: string;
  depth: number;
}

/** The element's own style: presentation attributes, then the style sheet, then its style attribute. */
function ownStyle(node: XNode, ctx: Context): Style {
  const style: Style = {};
  for (const [k, v] of Object.entries(node.attrs)) if (PROPERTIES.has(k)) style[k] = v.trim();
  for (const rule of ctx.rules) if (rule.match(node)) Object.assign(style, rule.style);
  if (node.attrs.style) Object.assign(style, declarations(node.attrs.style));
  for (const k of Object.keys(style)) if (style[k] === "inherit") delete style[k];
  return style;
}

const hrefOf = (node: XNode) => node.attrs.href ?? node.attrs["xlink:href"];

function referenced(value: string | undefined, ctx: Context): XNode | undefined {
  const id = /url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/.exec(value ?? "")?.[1];
  return id ? ctx.ids.get(id) : undefined;
}

/** A gradient element, following its href for stops and attributes it leaves out. */
function readGradient(
  node: XNode,
  ctx: Context,
  local: Box,
  m: Matrix,
  preTransformed: boolean,
): Gradient | null {
  const chain: XNode[] = [];
  for (let n: XNode | undefined = node; n && chain.length < 8 && !chain.includes(n);) {
    chain.push(n);
    const href = hrefOf(n);
    n = href?.startsWith("#") ? ctx.ids.get(href.slice(1)) : undefined;
  }
  const attr = (name: string) => chain.find((n) => n.attrs[name] !== undefined)?.attrs[name];
  const stopsFrom = chain.find((n) =>
    n.children.some((c) => typeof c !== "string" && localName(c.tag) === "stop"),
  );
  let last = 0;
  const stops: GradientStop[] = (stopsFrom?.children ?? []).flatMap((c) => {
    if (typeof c === "string" || localName(c.tag) !== "stop") return [];
    const style = ownStyle(c, ctx);
    const offset = Math.max(last, clamp01(fraction(c.attrs.offset, 0)));
    last = offset;
    const color = colorHex(
      style["stop-color"] ?? "black",
      Number.parseFloat(style["stop-opacity"] ?? "1"),
      style.color ?? "black",
    );
    return color && color !== "none" ? [{ offset, color }] : [];
  });
  if (!stops.length) return null;
  if (stops.length === 1) stops.push({ ...stops[0]! });
  const kind = localName(node.tag) === "radialGradient" ? "radial" : "linear";
  const user = attr("gradientUnits") === "userSpaceOnUse";
  const gt = parseTransform(attr("gradientTransform"));
  // Points in the box's own 0 to 1 space.
  const norm = (x: number, y: number): [number, number] => {
    const [tx, ty] = apply(gt, x, y);
    return user ? [(tx - local.x) / (local.w || 1), (ty - local.y) / (local.h || 1)] : [tx, ty];
  };
  const len = (v: string | undefined, fb: number, side: number) =>
    user ? length(v, fb * side, side) : fraction(v, fb);
  if (kind === "radial") {
    const [cx, cy] = norm(len(attr("cx"), 0.5, local.w), len(attr("cy"), 0.5, local.h));
    const side = user ? Math.sqrt((local.w ** 2 + local.h ** 2) / 2) || 1 : 1;
    const r =
      (len(attr("r"), 0.5, side) * Math.sqrt(Math.abs(gt[0] * gt[3] - gt[1] * gt[2]))) / side;
    return {
      kind,
      angle: 0,
      stops,
      ...(r3(cx) !== 0.5 && { cx: r3(cx) }),
      ...(r3(cy) !== 0.5 && { cy: r3(cy) }),
      ...(r3(r) !== 0.5 && { r: r3(r) }),
    };
  }
  const [x1, y1] = norm(len(attr("x1"), 0, local.w), len(attr("y1"), 0, local.h));
  const [x2, y2] = norm(len(attr("x2"), 1, local.w), len(attr("y2"), 0, local.h));
  let ux = x2 - x1;
  let uy = y2 - y1;
  const l = Math.hypot(ux, uy);
  if (!l) return { kind, angle: 0, stops: stops.map((s) => ({ ...s })) };
  ux /= l;
  uy /= l;
  // Where the original ends fall on a line through the box's center at the same angle.
  const along = (x: number, y: number) => (x - 0.5 + ux / 2) * ux + (y - 0.5 + uy / 2) * uy;
  const t1 = along(x1, y1);
  const t2 = along(x2, y2);
  const remapped = stops.map((s) => ({ ...s, offset: r3(clamp01(t1 + s.offset * (t2 - t1))) }));
  if (preTransformed) {
    // The shape's points were moved by the matrix; turn the gradient's direction with them.
    const flipX = Math.abs(m[1]) < 1e-9 && Math.abs(m[2]) < 1e-9;
    const vx = flipX ? Math.sign(m[0]) * ux : m[0] * ux + m[2] * uy;
    const vy = flipX ? Math.sign(m[3]) * uy : m[1] * ux + m[3] * uy;
    [ux, uy] = [vx, vy];
  }
  return { kind, angle: r3((Math.atan2(uy, ux) * 180) / Math.PI), stops: remapped };
}

interface Paint {
  fill: string;
  gradient?: Gradient;
  stroke: string;
  strokeWidth: number;
}

/** The element's fill and stroke, or null when its paint is something only an SVG can draw. */
function paintOf(
  style: Style,
  ctx: Context,
  local: Box,
  m: Matrix,
  preTransformed: boolean,
): Paint | null {
  const current = style.color ?? "black";
  const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  const fillValue = style.fill ?? "black";
  let fill = "none";
  let gradient: Gradient | undefined;
  if (/^url\(/i.test(fillValue)) {
    const ref = referenced(fillValue, ctx);
    const tag = ref && localName(ref.tag);
    if (tag === "linearGradient" || tag === "radialGradient") {
      gradient = readGradient(ref!, ctx, local, m, preTransformed) ?? undefined;
      const opacity = Number.parseFloat(style["fill-opacity"] ?? "1");
      if (gradient && opacity < 1)
        gradient.stops = gradient.stops.map((s) => ({
          ...s,
          color: colorHex(s.color, opacity, current) ?? s.color,
        }));
      fill = gradient ? (gradient.stops[0]?.color ?? "none") : "none";
    } else if (ref) return null;
    else {
      const fallback = fillValue.replace(/^url\([^)]*\)\s*/i, "");
      fill = fallback ? (colorHex(fallback, 1, current) ?? "none") : "none";
    }
  } else {
    const hex = colorHex(fillValue, Number.parseFloat(style["fill-opacity"] ?? "1"), current);
    if (hex === null) return null;
    fill = hex;
  }
  const strokeValue = style.stroke ?? "none";
  let stroke = "none";
  if (/^url\(/i.test(strokeValue)) {
    const ref = referenced(strokeValue, ctx);
    if (ref) return null;
  } else {
    const hex = colorHex(strokeValue, Number.parseFloat(style["stroke-opacity"] ?? "1"), current);
    if (hex === null) return null;
    stroke = hex;
  }
  const strokeWidth = stroke === "none" ? 0 : length(style["stroke-width"], 1) * scale;
  return {
    fill,
    ...(gradient && { gradient }),
    stroke,
    strokeWidth: r3(Math.min(512, strokeWidth)),
  };
}

const withAlpha = (color: string, opacity: number) => {
  if (color === "none") return color;
  const parsed = parseCssColor(color);
  if (!parsed) return color;
  const rgba = rgbaOf(parsed);
  rgba[3] = Math.round(rgba[3] * opacity);
  return hexOf(rgba);
};

/**
 * A shape painted once (fill or stroke, not both) shows its opacity in that color's alpha, so the
 * color picker starts from what's drawn. Fill and stroke together overlap, so those keep opacity.
 */
function foldOpacity(paint: Paint, opacity: number): Paint & { opacity: number } {
  const fills = paint.fill !== "none" || !!paint.gradient;
  const strokes = paint.stroke !== "none" && paint.strokeWidth > 0;
  if (opacity >= 1 || fills === strokes) return { ...paint, opacity: r3(opacity) };
  return {
    ...paint,
    fill: withAlpha(paint.fill, opacity),
    ...(paint.gradient && {
      gradient: {
        ...paint.gradient,
        stops: paint.gradient.stops.map((s) => ({ ...s, color: withAlpha(s.color, opacity) })),
      },
    }),
    stroke: withAlpha(paint.stroke, opacity),
    opacity: 1,
  };
}

const NEEDS_SVG = ["clip-path", "mask", "filter", "marker-start", "marker-mid", "marker-end"];
const SKIPPED = new Set([
  "defs",
  "style",
  "metadata",
  "title",
  "desc",
  "clipPath",
  "mask",
  "pattern",
  "linearGradient",
  "radialGradient",
  "symbol",
  "marker",
  "filter",
  "script",
]);

/** Reads an element's children as a group. */
function inGroup(node: XNode, ctx: Context, read: () => void) {
  const parent = ctx.group;
  const name = node.attrs["inkscape:label"] ?? node.attrs.id ?? "";
  // Not one of the names drawing apps number groups with.
  const named = name && !/^(?:g|group|layer)[-_ ]?\d+$/i.test(name);
  ctx.group = `import-${ctx.groups.length}`;
  ctx.groups.push({
    id: ctx.group,
    ...(named && { name: name.slice(0, 100) }),
    ...(parent && { parent }),
  });
  read();
  ctx.group = parent;
}

/** Drops groups that hold one thing, and any around the whole picture: files often have them for nothing. */
function usefulGroups(nodes: VectorNode[], ctx: Context, top = true): VectorNode[] {
  const out = nodes.flatMap((node): VectorNode[] => {
    if ("shape" in node) return [node];
    const children = usefulGroups(node.children, ctx, false);
    const [only] = children;
    if (children.length > 1) return [{ group: { ...node.group, id: ctx.makeId() }, children }];
    if (!only || !node.group.name) return children;
    const { name } = node.group;
    return "shape" in only
      ? [{ shape: { ...only.shape, name: only.shape.name ?? name } }]
      : [{ ...only, group: { ...only.group, name: only.group.name ?? name } }];
  });
  const [only] = out;
  return top && out.length === 1 && only && "group" in only ? only.children : out;
}

const matrixText = (m: Matrix) => `matrix(${m.map(r3).join(" ")})`;

/** Keeps an element no shape can hold: drawn as an SVG image over the whole picture, in order. */
function keep(node: XNode, inherited: Style, m: Matrix, opacity: number, ctx: Context) {
  const style = Object.entries(inherited)
    .map(([k, v]) => `${k}:${v}`)
    .join(";");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${ctx.width}" height="${ctx.height}" viewBox="0 0 ${ctx.width} ${ctx.height}">${ctx.keep}<g transform="${matrixText(m)}"${opacity < 1 ? ` opacity="${r3(opacity)}"` : ""}${style ? ` style="${escapeXml(style)}"` : ""}>${xmlOf(node)}</g></svg>`;
  const bytes = new TextEncoder().encode(cleanSvg(svg) ?? "");
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  ctx.shapes.push({
    id: ctx.makeId(),
    ...(ctx.group && { group: ctx.group }),
    kind: "image",
    x: 0,
    y: 0,
    w: ctx.width,
    h: ctx.height,
    href: `data:image/svg+xml;base64,${btoa(bin)}`,
    fill: "none",
    stroke: "none",
    strokeWidth: 0,
    rotation: 0,
    opacity: 1,
    name: `Kept ${localName(node.tag)}`,
  });
}

const ellipseSegments = (cx: number, cy: number, rx: number, ry: number): Segment[] => {
  const k = 0.5522847498;
  return [
    ["M", cx + rx, cy],
    ["C", cx + rx, cy + ry * k, cx + rx * k, cy + ry, cx, cy + ry],
    ["C", cx - rx * k, cy + ry, cx - rx, cy + ry * k, cx - rx, cy],
    ["C", cx - rx, cy - ry * k, cx - rx * k, cy - ry, cx, cy - ry],
    ["C", cx + rx * k, cy - ry, cx + rx, cy - ry * k, cx + rx, cy],
    ["Z"],
  ];
};

function rectSegments(
  x: number,
  y: number,
  w: number,
  h: number,
  rx: number,
  ry: number,
): Segment[] {
  if (!rx || !ry)
    return [["M", x, y], ["L", x + w, y], ["L", x + w, y + h], ["L", x, y + h], ["Z"]];
  const k = 0.5522847498;
  return [
    ["M", x + rx, y],
    ["L", x + w - rx, y],
    ["C", x + w - rx + rx * k, y, x + w, y + ry - ry * k, x + w, y + ry],
    ["L", x + w, y + h - ry],
    ["C", x + w, y + h - ry + ry * k, x + w - rx + rx * k, y + h, x + w - rx, y + h],
    ["L", x + rx, y + h],
    ["C", x + rx - rx * k, y + h, x, y + h - ry + ry * k, x, y + h - ry],
    ["L", x, y + ry],
    ["C", x, y + ry - ry * k, x + rx - rx * k, y, x + rx, y],
    ["Z"],
  ];
}

const localBox = (segments: Segment[]): Box =>
  boundsOf({
    id: "b",
    kind: "curve",
    segments,
    fill: "none",
    stroke: "none",
    strokeWidth: 0,
    rotation: 0,
    opacity: 1,
  });

/** The matrix as a turn and an even scale, when it is one (no skew, no mirroring). */
function similarity(m: Matrix): { scale: number; angle: number } | null {
  const [a, b, c, d] = m;
  if (Math.abs(a - d) > 1e-6 || Math.abs(b + c) > 1e-6) return null;
  const scale = Math.hypot(a, b);
  if (!scale) return null;
  return { scale, angle: (Math.atan2(b, a) * 180) / Math.PI };
}

const axisAligned = (m: Matrix) => Math.abs(m[1]) < 1e-9 && Math.abs(m[2]) < 1e-9;

function walk(node: XNode, parent: Style, m0: Matrix, opacity0: number, ctx: Context) {
  if (ctx.depth > 64) return;
  const tag = localName(node.tag);
  if (node.tag.includes(":") || SKIPPED.has(tag)) return;
  const own = ownStyle(node, ctx);
  const style: Style = {};
  for (const k of INHERITED) if (parent[k] !== undefined) style[k] = parent[k]!;
  Object.assign(style, own);
  if (style.display === "none") return;
  const m = multiply(m0, parseTransform(node.attrs.transform));
  const opacity = opacity0 * clamp01(Number.parseFloat(own.opacity ?? "1"));
  const inheritedOnly = Object.fromEntries(
    INHERITED.flatMap((k) => (parent[k] ? [[k, parent[k]!]] : [])),
  );
  if (NEEDS_SVG.some((k) => own[k] && own[k] !== "none"))
    return keep(node, inheritedOnly, m0, opacity0, ctx);
  const hidden = style.visibility === "hidden" || style.visibility === "collapse";
  const base = (paint: Paint) => ({
    id: ctx.makeId(),
    ...foldOpacity(paint, opacity),
    rotation: 0,
    ...(node.attrs.id && { name: node.attrs.id.slice(0, 100) }),
    ...(hidden && { hidden: true }),
    ...(ctx.group && { group: ctx.group }),
  });
  const a = (name: string, fb = 0, side = 0) => length(node.attrs[name], fb, side);
  const curve = (segments: Segment[], closedHint = false) => {
    if (!segments.length) return;
    const local = localBox(segments);
    const paint = paintOf(style, ctx, local, m, true);
    if (!paint) return keep(node, inheritedOnly, m0, opacity0, ctx);
    const cap = style["stroke-linecap"];
    const join = style["stroke-linejoin"];
    ctx.shapes.push({
      ...base(paint),
      kind: "curve",
      segments: mapSegments(segments, (x, y) => apply(m, x, y)),
      ...(style["fill-rule"] === "evenodd" && { evenOdd: true }),
      ...((cap === "round" || cap === "square") && { cap }),
      ...((join === "round" || join === "bevel") && { join }),
    });
    void closedHint;
  };
  /** A box shape (rect or ellipse) kept as one when the matrix allows, else as a curve. */
  const boxShape = (kind: "rect" | "ellipse", box: Box, radius: number, segments: Segment[]) => {
    const sim = similarity(m);
    if (axisAligned(m)) {
      const [x1, y1] = apply(m, box.x, box.y);
      const [x2, y2] = apply(m, box.x + box.w, box.y + box.h);
      const sx = Math.abs(m[0]);
      const sy = Math.abs(m[3]);
      if (kind === "rect" && radius && Math.abs(sx - sy) > 1e-6) return curve(segments);
      const paint = paintOf(style, ctx, box, m, true);
      if (!paint) return keep(node, inheritedOnly, m0, opacity0, ctx);
      const rect = {
        x: Math.min(x1, x2),
        y: Math.min(y1, y2),
        w: Math.abs(x2 - x1),
        h: Math.abs(y2 - y1),
      };
      ctx.shapes.push(
        kind === "rect"
          ? { ...base(paint), kind, ...rect, radius: r3(radius * sx) }
          : { ...base(paint), kind, ...rect },
      );
      return;
    }
    if (sim) {
      const paint = paintOf(style, ctx, box, m, false);
      if (!paint) return keep(node, inheritedOnly, m0, opacity0, ctx);
      const [cx, cy] = apply(m, box.x + box.w / 2, box.y + box.h / 2);
      const w = box.w * sim.scale;
      const h = box.h * sim.scale;
      const rotation = kind === "ellipse" && box.w === box.h ? 0 : r3(sim.angle);
      const rect = { x: cx - w / 2, y: cy - h / 2, w, h };
      ctx.shapes.push(
        kind === "rect"
          ? { ...base(paint), kind, ...rect, radius: r3(radius * sim.scale), rotation }
          : { ...base(paint), kind, ...rect, rotation },
      );
      return;
    }
    curve(segments);
  };

  switch (tag) {
    case "svg":
    case "g":
    case "a":
    case "switch": {
      const inner = tag === "svg" && ctx.depth > 0 ? multiply(m, [1, 0, 0, 1, a("x"), a("y")]) : m;
      const readChildren = () => {
        for (const child of node.children)
          if (typeof child !== "string") walk(child, style, inner, opacity, ctx);
      };
      ctx.depth++;
      if (ctx.depth === 1) readChildren();
      else inGroup(node, ctx, readChildren);
      ctx.depth--;
      return;
    }
    case "use": {
      const href = hrefOf(node);
      const target = href?.startsWith("#") ? ctx.ids.get(href.slice(1)) : undefined;
      if (!target || localName(target.tag) === "symbol")
        return keep(node, inheritedOnly, m0, opacity0, ctx);
      ctx.depth++;
      walk(target, style, multiply(m, [1, 0, 0, 1, a("x"), a("y")]), opacity, ctx);
      ctx.depth--;
      return;
    }
    case "rect": {
      const w = a("width", 0, ctx.width);
      const h = a("height", 0, ctx.height);
      if (w <= 0 || h <= 0) return;
      const x = a("x", 0, ctx.width);
      const y = a("y", 0, ctx.height);
      let rx = node.attrs.rx !== undefined ? a("rx") : node.attrs.ry !== undefined ? a("ry") : 0;
      let ry = node.attrs.ry !== undefined ? a("ry") : rx;
      rx = Math.min(Math.max(0, rx), w / 2);
      ry = Math.min(Math.max(0, ry), h / 2);
      const segments = rectSegments(x, y, w, h, rx, ry);
      if (Math.abs(rx - ry) > 1e-6) return curve(segments);
      return boxShape("rect", { x, y, w, h }, rx, segments);
    }
    case "circle":
    case "ellipse": {
      const cx = a("cx", 0, ctx.width);
      const cy = a("cy", 0, ctx.height);
      const rx = tag === "circle" ? a("r") : node.attrs.rx !== undefined ? a("rx") : a("ry");
      const ry = tag === "circle" ? a("r") : node.attrs.ry !== undefined ? a("ry") : rx;
      if (rx <= 0 || ry <= 0) return;
      return boxShape(
        "ellipse",
        { x: cx - rx, y: cy - ry, w: rx * 2, h: ry * 2 },
        0,
        ellipseSegments(cx, cy, rx, ry),
      );
    }
    case "line": {
      const p1 = apply(m, a("x1"), a("y1"));
      const p2 = apply(m, a("x2"), a("y2"));
      if (style["stroke-linecap"] !== "round")
        return curve([
          ["M", a("x1"), a("y1")],
          ["L", a("x2"), a("y2")],
        ]);
      const paint = paintOf(
        style,
        ctx,
        localBox([
          ["M", ...p1],
          ["L", ...p2],
        ]),
        m,
        true,
      );
      if (!paint) return keep(node, inheritedOnly, m0, opacity0, ctx);
      ctx.shapes.push({
        ...base({ ...paint, fill: "none" }),
        kind: "line",
        x1: p1[0],
        y1: p1[1],
        x2: p2[0],
        y2: p2[1],
      });
      return;
    }
    case "polyline":
    case "polygon": {
      const n = numbers(node.attrs.points ?? "");
      const segments: Segment[] = [];
      for (let i = 0; i + 1 < n.length; i += 2)
        segments.push([segments.length ? "L" : "M", n[i]!, n[i + 1]!] as Segment);
      if (tag === "polygon" && segments.length) segments.push(["Z"]);
      return curve(segments);
    }
    case "path":
      return curve(parsePathData(node.attrs.d ?? ""));
    case "text": {
      const text = textOf(node);
      if (!text.trim()) return;
      const paint = paintOf(style, ctx, { x: 0, y: 0, w: 1, h: 1 }, m, false);
      if (!paint) return keep(node, inheritedOnly, m0, opacity0, ctx);
      const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
      const size = length(style["font-size"], 16) * scale;
      const [x, y] = apply(m, a("x"), a("y"));
      const weight = style["font-weight"] ?? "";
      ctx.shapes.push({
        ...base(paint),
        kind: "text",
        x,
        // SVG places text on its baseline; ours hangs from the top.
        y: y - size * 0.8,
        text: text.slice(0, 1000),
        font: FONT_OF(style["font-family"]),
        size: Math.min(1024, Math.max(1, size)),
        bold: weight === "bold" || weight === "bolder" || Number(weight) >= 600,
        italic: style["font-style"] === "italic" || style["font-style"] === "oblique",
        rotation: r3(similarity(m)?.angle ?? 0),
      });
      return;
    }
    case "image": {
      const href = hrefOf(node) ?? "";
      const w = a("width", 0, ctx.width);
      const h = a("height", 0, ctx.height);
      if (
        /^data:image\/(?:png|jpeg|gif|webp|svg\+xml);base64,/.test(href) &&
        axisAligned(m) &&
        w > 0 &&
        h > 0
      ) {
        const [x1, y1] = apply(m, a("x"), a("y"));
        const [x2, y2] = apply(m, a("x") + w, a("y") + h);
        ctx.shapes.push({
          ...base({ fill: "none", stroke: "none", strokeWidth: 0 }),
          kind: "image",
          x: Math.min(x1, x2),
          y: Math.min(y1, y2),
          w: Math.abs(x2 - x1),
          h: Math.abs(y2 - y1),
          href: href.replace(/\s/g, ""),
        });
        return;
      }
      return keep(node, inheritedOnly, m0, opacity0, ctx);
    }
    default:
      return keep(node, inheritedOnly, m0, opacity0, ctx);
  }
}

function textOf(node: XNode): string {
  const parts: string[] = [];
  let line = "";
  for (const child of node.children) {
    if (typeof child === "string") line += child;
    else if (localName(child.tag) === "tspan" || localName(child.tag) === "textPath") {
      const starts =
        child.attrs.x !== undefined || child.attrs.dy !== undefined || child.attrs.y !== undefined;
      if (starts && line.trim()) {
        parts.push(line);
        line = "";
      }
      line += textOf(child);
    }
  }
  parts.push(line);
  return parts
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function collectIds(node: XNode, ids: Map<string, XNode>, styles: string[]) {
  if (node.attrs.id && !ids.has(node.attrs.id)) ids.set(node.attrs.id, node);
  if (localName(node.tag) === "style")
    styles.push(node.children.filter((c): c is string => typeof c === "string").join(""));
  for (const child of node.children) if (typeof child !== "string") collectIds(child, ids, styles);
}

function definitions(node: XNode, out: XNode[]) {
  for (const child of node.children) {
    if (typeof child === "string") continue;
    const tag = localName(child.tag);
    if (tag === "defs" || tag === "style") out.push(child);
    else definitions(child, out);
  }
}

let counter = 0;

/** An SVG file as shapes the vector editor can change, or null when it isn't an SVG. */
export function importSvg(text: string, makeId = () => `svg${++counter}`): VectorDoc | null {
  const root = parseXml(text);
  if (!root || localName(root.tag) !== "svg") return null;
  const box = numbers(root.attrs.viewBox ?? "");
  const hasBox = box.length === 4 && box[2]! > 0 && box[3]! > 0;
  const naturalW = hasBox ? box[2]! : length(root.attrs.width, 300);
  const naturalH = hasBox ? box[3]! : length(root.attrs.height, 150);
  const width = Math.max(1, Math.min(MAX_SIDE, Math.round(naturalW) || 1));
  const height = Math.max(1, Math.min(MAX_SIDE, Math.round(naturalH) || 1));
  const ids = new Map<string, XNode>();
  const styles: string[] = [];
  collectIds(root, ids, styles);
  const defs: XNode[] = [];
  definitions(root, defs);
  const ctx: Context = {
    ids,
    rules: styles.flatMap(readRules),
    makeId,
    width,
    height,
    keep: defs.map(xmlOf).join(""),
    shapes: [],
    groups: [],
    depth: 0,
  };
  const m: Matrix = hasBox
    ? multiply([width / box[2]!, 0, 0, height / box[3]!, 0, 0], [1, 0, 0, 1, -box[0]!, -box[1]!])
    : IDENTITY;
  walk(root, {}, m, 1, ctx);
  const doc = { width, height, shapes: ctx.shapes, groups: ctx.groups };
  return withTree(doc, usefulGroups(treeOf(doc), ctx));
}

/**
 * Sprocket's vector pictures (ADR 0042): shapes in our own model, drawn by React in the editor and
 * written out as SVG we generate. The shapes ride along in the SVG as base64 JSON, so editing one
 * again reads that JSON (checked field by field). Any other SVG is turned into shapes by
 * `svgImport.ts`.
 */

import { treeOf, withTree, type VectorNode } from "./vectorGroups.ts";

export type ShapeKind = "rect" | "ellipse" | "line" | "path" | "curve" | "text" | "image";

export const STROKE_ALIGNS = ["inside", "center", "outside"] as const;
export type StrokeAlign = (typeof STROKE_ALIGNS)[number];

export interface GradientStop {
  /** 0 to 1 along the gradient. */
  offset: number;
  /** A hex color. */
  color: string;
}

/** A gradient across the shape's bounds: positions are fractions of its box. */
export interface Gradient {
  kind: "linear" | "radial";
  /** Degrees, for linear: 0 runs left to right, 90 top to bottom. */
  angle: number;
  stops: GradientStop[];
  /** Radial's center and radius; half the box when left out. */
  cx?: number;
  cy?: number;
  r?: number;
}

export const FONTS = ["sans-serif", "serif", "monospace", "cursive", "system-ui"] as const;
export type Font = (typeof FONTS)[number];

interface Base {
  id: string;
  /** A hex color, or "none". */
  fill: string;
  stroke: string;
  strokeWidth: number;
  /** Degrees, around the shape's center. */
  rotation: number;
  opacity: number;
  /** Shown in the layers list; the kind's name when left out. */
  name?: string;
  hidden?: boolean;
  /** The id of the group it's in. */
  group?: string;
  /** Where the stroke sits on a closed shape's edge; center when left out. */
  strokeAlign?: StrokeAlign;
  /** Paints the fill in place of `fill`. */
  gradient?: Gradient;
}

export interface RectShape extends Base {
  kind: "rect";
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
}

export interface EllipseShape extends Base {
  kind: "ellipse";
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LineShape extends Base {
  kind: "line";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PathShape extends Base {
  kind: "path";
  points: [number, number][];
  closed: boolean;
}

export type Segment =
  | ["M", number, number]
  | ["L", number, number]
  | ["Q", number, number, number, number]
  | ["C", number, number, number, number, number, number]
  | ["Z"];

/** Any outline of lines and curves, in absolute coordinates: what an SVG path turns into. */
export interface CurveShape extends Base {
  kind: "curve";
  segments: Segment[];
  evenOdd?: boolean;
  cap?: "butt" | "round" | "square";
  join?: "miter" | "round" | "bevel";
}

/** A picture placed in the box: an embedded image, or part of an SVG kept as it was. */
export interface ImageShape extends Base {
  kind: "image";
  x: number;
  y: number;
  w: number;
  h: number;
  href: string;
}

export interface TextShape extends Base {
  kind: "text";
  x: number;
  y: number;
  text: string;
  font: Font;
  size: number;
  bold: boolean;
  italic: boolean;
}

export type Shape =
  | RectShape
  | EllipseShape
  | LineShape
  | PathShape
  | CurveShape
  | TextShape
  | ImageShape;

export interface ShapeGroup {
  id: string;
  name?: string;
  hidden?: boolean;
  /** The id of the group around it. */
  parent?: string;
}

export interface VectorDoc {
  width: number;
  height: number;
  /** Back to front, with each group's shapes side by side. */
  shapes: Shape[];
  groups?: ShapeGroup[];
  /** A picture under the shapes, kept from an image that wasn't drawn here: a data URL. */
  backdrop?: string;
}

export const MAX_SIDE = 4096;
const MAX_SHAPES = 2000;
const MAX_POINTS = 5000;
const MAX_TEXT = 1000;
const MAX_SEGMENTS = 20000;
const MAX_STOPS = 32;
const SEGMENT_SIZE: Record<string, number> = { M: 2, L: 2, Q: 4, C: 6, Z: 0 };

const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const BACKDROP = /^data:image\/(?:png|jpeg|gif|webp|svg\+xml);base64,[A-Za-z0-9+/]+=*$/;
const ID = /^[\w-]{1,64}$/;

const num = (v: unknown, fallback: number, min = -1e6, max = 1e6) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const color = (v: unknown, fallback: string) =>
  v === "none" || (typeof v === "string" && COLOR.test(v)) ? (v as string) : fallback;
const bool = (v: unknown) => v === true;

export function parseGradient(raw: unknown): Gradient | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  if (r.kind !== "linear" && r.kind !== "radial") return undefined;
  const stops = (Array.isArray(r.stops) ? r.stops : [])
    .slice(0, MAX_STOPS)
    .flatMap((s): GradientStop[] => {
      if (!s || typeof s !== "object") return [];
      const stop = s as Record<string, unknown>;
      const c = color(stop.color, "none");
      return c === "none" ? [] : [{ offset: num(stop.offset, 0, 0, 1), color: c }];
    })
    .sort((a, b) => a.offset - b.offset);
  if (stops.length < 2) return undefined;
  return {
    kind: r.kind,
    angle: num(r.angle, 0, -360, 360),
    stops,
    ...(typeof r.cx === "number" && { cx: num(r.cx, 0.5, -10, 10) }),
    ...(typeof r.cy === "number" && { cy: num(r.cy, 0.5, -10, 10) }),
    ...(typeof r.r === "number" && { r: num(r.r, 0.5, 0, 10) }),
  };
}

function base(r: Record<string, unknown>, i: number): Base {
  const name = typeof r.name === "string" ? r.name.trim().slice(0, 100) : "";
  const gradient = parseGradient(r.gradient);
  return {
    id: typeof r.id === "string" && ID.test(r.id) ? r.id : `s${i}`,
    fill: color(r.fill, "none"),
    stroke: color(r.stroke, "none"),
    strokeWidth: num(r.strokeWidth, 0, 0, 512),
    rotation: num(r.rotation, 0, -360, 360),
    opacity: num(r.opacity, 1, 0, 1),
    ...(name && { name }),
    ...(r.hidden === true && { hidden: true }),
    ...(typeof r.group === "string" && ID.test(r.group) && { group: r.group }),
    ...((r.strokeAlign === "inside" || r.strokeAlign === "outside") && {
      strokeAlign: r.strokeAlign,
    }),
    ...(gradient && { gradient }),
  };
}

function parseSegments(raw: unknown): Segment[] {
  const out: Segment[] = [];
  for (const seg of (Array.isArray(raw) ? raw : []).slice(0, MAX_SEGMENTS)) {
    if (!Array.isArray(seg) || typeof seg[0] !== "string") continue;
    const size = SEGMENT_SIZE[seg[0]];
    if (size === undefined || seg.length !== size + 1) continue;
    const nums = seg.slice(1);
    if (!nums.every((n) => typeof n === "number" && Number.isFinite(n))) continue;
    if (!out.length && seg[0] !== "M") continue;
    out.push([seg[0], ...nums.map((n) => num(n, 0))] as Segment);
  }
  return out;
}

/** A shape from untrusted JSON, every field checked, or null when it isn't one. */
export function parseShape(raw: unknown, i = 0): Shape | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const b = base(r, i);
  switch (r.kind) {
    case "rect":
      return {
        ...b,
        kind: "rect",
        x: num(r.x, 0),
        y: num(r.y, 0),
        w: num(r.w, 0, 0),
        h: num(r.h, 0, 0),
        radius: num(r.radius, 0, 0, 1e6),
      };
    case "ellipse":
      return {
        ...b,
        kind: "ellipse",
        x: num(r.x, 0),
        y: num(r.y, 0),
        w: num(r.w, 0, 0),
        h: num(r.h, 0, 0),
      };
    case "line":
      return {
        ...b,
        kind: "line",
        x1: num(r.x1, 0),
        y1: num(r.y1, 0),
        x2: num(r.x2, 0),
        y2: num(r.y2, 0),
      };
    case "path": {
      const points = (Array.isArray(r.points) ? r.points : [])
        .slice(0, MAX_POINTS)
        .flatMap((p): [number, number][] =>
          Array.isArray(p) &&
          p.length === 2 &&
          p.every((n) => typeof n === "number" && Number.isFinite(n))
            ? [[num(p[0], 0), num(p[1], 0)]]
            : [],
        );
      return points.length ? { ...b, kind: "path", points, closed: bool(r.closed) } : null;
    }
    case "curve": {
      const segments = parseSegments(r.segments);
      if (!segments.length) return null;
      return {
        ...b,
        kind: "curve",
        segments,
        ...(r.evenOdd === true && { evenOdd: true }),
        ...((r.cap === "butt" || r.cap === "round" || r.cap === "square") && { cap: r.cap }),
        ...((r.join === "miter" || r.join === "round" || r.join === "bevel") && { join: r.join }),
      };
    }
    case "image":
      if (typeof r.href !== "string" || !BACKDROP.test(r.href)) return null;
      return {
        ...b,
        kind: "image",
        x: num(r.x, 0),
        y: num(r.y, 0),
        w: num(r.w, 0, 0),
        h: num(r.h, 0, 0),
        href: r.href,
      };
    case "text": {
      const text = typeof r.text === "string" ? r.text.slice(0, MAX_TEXT) : "";
      const font = FONTS.find((f) => f === r.font) ?? "sans-serif";
      return {
        ...b,
        kind: "text",
        x: num(r.x, 0),
        y: num(r.y, 0),
        text,
        font,
        size: num(r.size, 16, 1, 1024),
        bold: bool(r.bold),
        italic: bool(r.italic),
      };
    }
    default:
      return null;
  }
}

function parseGroups(raw: unknown, shapes: Shape[]): ShapeGroup[] {
  const taken = new Set(shapes.map((s) => s.id));
  const groups = new Map<string, ShapeGroup>();
  for (const item of (Array.isArray(raw) ? raw : []).slice(0, MAX_SHAPES)) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    if (typeof r.id !== "string" || !ID.test(r.id) || groups.has(r.id) || taken.has(r.id)) continue;
    const name = typeof r.name === "string" ? r.name.trim().slice(0, 100) : "";
    groups.set(r.id, {
      id: r.id,
      ...(name && { name }),
      ...(r.hidden === true && { hidden: true }),
      ...(typeof r.parent === "string" && ID.test(r.parent) && { parent: r.parent }),
    });
  }
  return [...groups.values()];
}

export function parseDoc(raw: unknown): VectorDoc | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (num(r.width, 0) < 1 || num(r.height, 0) < 1) return null;
  const width = Math.round(num(r.width, 1, 1, MAX_SIDE));
  const height = Math.round(num(r.height, 1, 1, MAX_SIDE));
  const shapes = (Array.isArray(r.shapes) ? r.shapes : [])
    .slice(0, MAX_SHAPES)
    .flatMap((s, i) => parseShape(s, i) ?? []);
  const backdrop =
    typeof r.backdrop === "string" && BACKDROP.test(r.backdrop) ? r.backdrop : undefined;
  const doc = { width, height, shapes, groups: parseGroups(r.groups, shapes) };
  // Through the tree, so groups that don't exist or hold each other are gone.
  return { ...withTree(doc, treeOf(doc)), ...(backdrop && { backdrop }) };
}

// The shapes travel inside the SVG as base64, so nothing in them can close the element early.
const META_OPEN = '<metadata id="sprocket-vector">';
const META = /<metadata id="sprocket-vector">([A-Za-z0-9+/]+=*)<\/metadata>/;

const toBase64 = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
const fromBase64 = (b64: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

/** The shapes in an SVG this editor wrote, found by text search and checked; null for any other SVG. */
export function readDoc(svg: string): VectorDoc | null {
  const match = META.exec(svg);
  if (!match) return null;
  try {
    return parseDoc(JSON.parse(fromBase64(match[1]!)));
  } catch {
    return null;
  }
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function centerOf(s: Shape): [number, number] {
  const b = boundsOf(s);
  return [b.x + b.w / 2, b.y + b.h / 2];
}

let measurer: CanvasRenderingContext2D | null | undefined;

// Measured with the page's fonts in the browser; an estimate in tests and on the server.
function lineWidth(line: string, s: Pick<TextShape, "font" | "size" | "bold" | "italic">) {
  if (measurer === undefined)
    measurer =
      typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!measurer) return line.length * s.size * (s.font === "monospace" ? 0.6 : 0.55);
  measurer.font = `${s.italic ? "italic " : ""}${s.bold ? "bold " : ""}${s.size}px ${s.font}`;
  return measurer.measureText(line).width;
}

/** Where a text's lines sit. */
export function textBox(s: Omit<TextShape, keyof Base | "kind">) {
  const lines = s.text.split("\n");
  const w = Math.max(s.size * 0.3, ...lines.map((l) => lineWidth(l, s)));
  return { x: s.x, y: s.y, w, h: lines.length * s.size * 1.2 };
}

/** Every point a curve passes through, with its bends sampled. */
function curvePoints(segments: Segment[]): [number, number][] {
  const out: [number, number][] = [];
  let x = 0;
  let y = 0;
  for (const seg of segments) {
    if (seg[0] === "M" || seg[0] === "L") {
      [x, y] = [seg[1], seg[2]];
      out.push([x, y]);
    } else if (seg[0] === "Q" || seg[0] === "C") {
      const pts = [x, y, ...(seg.slice(1) as number[])];
      for (let k = 1; k <= 8; k++) {
        const t = k / 8;
        const u = 1 - t;
        if (seg[0] === "Q")
          out.push([
            u * u * pts[0]! + 2 * u * t * pts[2]! + t * t * pts[4]!,
            u * u * pts[1]! + 2 * u * t * pts[3]! + t * t * pts[5]!,
          ]);
        else
          out.push([
            u ** 3 * pts[0]! + 3 * u * u * t * pts[2]! + 3 * u * t * t * pts[4]! + t ** 3 * pts[6]!,
            u ** 3 * pts[1]! + 3 * u * u * t * pts[3]! + 3 * u * t * t * pts[5]! + t ** 3 * pts[7]!,
          ]);
      }
      [x, y] = [pts.at(-2)!, pts.at(-1)!];
    }
  }
  return out;
}

const boxOfPoints = (points: [number, number][]) => {
  if (!points.length) return { x: 0, y: 0, w: 0, h: 0 };
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};

export function boundsOf(s: Shape): { x: number; y: number; w: number; h: number } {
  switch (s.kind) {
    case "rect":
    case "ellipse":
    case "image":
      return { x: s.x, y: s.y, w: s.w, h: s.h };
    case "curve":
      return boxOfPoints(curvePoints(s.segments));
    case "line":
      return {
        x: Math.min(s.x1, s.x2),
        y: Math.min(s.y1, s.y2),
        w: Math.abs(s.x2 - s.x1),
        h: Math.abs(s.y2 - s.y1),
      };
    case "path":
      return boxOfPoints(s.points);
    case "text":
      return textBox(s);
  }
}

export const segmentsData = (segments: Segment[]) =>
  segments.map(([c, ...n]) => c + n.map(r3).join(" ")).join("");

/** A smooth line through the points: each corner rounded through the midpoints around it. */
export function pathData(points: [number, number][], closed: boolean): string {
  if (!points.length) return "";
  const [first, ...rest] = points;
  if (rest.length < 2)
    return `M${r3(first![0])} ${r3(first![1])}${rest.map((p) => `L${r3(p[0])} ${r3(p[1])}`).join("")}${closed ? "Z" : ""}`;
  let d = `M${r3(first![0])} ${r3(first![1])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i]!;
    const [nx, ny] = points[i + 1]!;
    d += `Q${r3(x)} ${r3(y)} ${r3((x + nx) / 2)} ${r3((y + ny) / 2)}`;
  }
  const last = points.at(-1)!;
  d += `L${r3(last[0])} ${r3(last[1])}`;
  return closed ? `${d}Z` : d;
}

/** One SVG element to draw: its tag, attributes (named as React names them) and children. */
export interface SvgNode {
  tag: string;
  attrs: Record<string, string | number>;
  children?: (SvgNode | string)[];
}

/** What a shape draws as, with the definitions (gradients, clips) it points at. */
export interface ShapeNodes {
  defs: SvgNode[];
  node: SvgNode;
}

/** Whether the shape has an inside, for strokes that sit inside or outside its edge. */
export function isClosed(s: Shape): boolean {
  if (s.kind === "rect" || s.kind === "ellipse") return true;
  if (s.kind === "path") return s.closed;
  if (s.kind === "curve") return s.segments.at(-1)?.[0] === "Z";
  return false;
}

export const hasFill = (s: Shape) => s.kind !== "line" && s.kind !== "image";

/** The shape's outline as one element, without paint. */
function geometry(s: Shape): SvgNode {
  switch (s.kind) {
    case "rect":
      return {
        tag: "rect",
        attrs: {
          x: r3(s.x),
          y: r3(s.y),
          width: r3(s.w),
          height: r3(s.h),
          ...(s.radius > 0 && { rx: r3(s.radius) }),
        },
      };
    case "ellipse":
      return {
        tag: "ellipse",
        attrs: {
          cx: r3(s.x + s.w / 2),
          cy: r3(s.y + s.h / 2),
          rx: r3(s.w / 2),
          ry: r3(s.h / 2),
        },
      };
    case "line":
      return {
        tag: "line",
        attrs: {
          x1: r3(s.x1),
          y1: r3(s.y1),
          x2: r3(s.x2),
          y2: r3(s.y2),
          strokeLinecap: "round",
        },
      };
    case "path":
      return {
        tag: "path",
        attrs: {
          d: pathData(s.points, s.closed),
          strokeLinecap: "round",
          strokeLinejoin: "round",
        },
      };
    case "curve":
      return {
        tag: "path",
        attrs: {
          d: segmentsData(s.segments),
          ...(s.evenOdd && { fillRule: "evenodd", clipRule: "evenodd" }),
          ...(s.cap && s.cap !== "butt" && { strokeLinecap: s.cap }),
          ...(s.join && s.join !== "miter" && { strokeLinejoin: s.join }),
        },
      };
    case "image":
      return {
        tag: "image",
        attrs: {
          href: s.href,
          x: r3(s.x),
          y: r3(s.y),
          width: r3(s.w),
          height: r3(s.h),
          preserveAspectRatio: "none",
        },
      };
    case "text":
      return {
        tag: "text",
        attrs: {
          x: r3(s.x),
          y: r3(s.y),
          fontFamily: s.font,
          fontSize: r3(s.size),
          ...(s.bold && { fontWeight: "bold" }),
          ...(s.italic && { fontStyle: "italic" }),
          dominantBaseline: "hanging",
        },
        children: s.text.split("\n").map((line, i) => ({
          tag: "tspan",
          attrs: { x: r3(s.x), ...(i && { dy: "1.2em" }) },
          children: [line || " "],
        })),
      };
  }
}

/** A hex color as an SVG color and opacity, for the places that don't take 8-digit hex. */
function splitAlpha(hex: string): [string, number] {
  if (hex.length === 9) return [hex.slice(0, 7), r3(Number.parseInt(hex.slice(7), 16) / 255)];
  if (hex.length === 5)
    return [hex.slice(0, 4), r3(Number.parseInt(hex.slice(4).repeat(2), 16) / 255)];
  return [hex, 1];
}

/** Where a linear gradient at this angle starts and ends in its box. */
export function gradientEnds(angle: number) {
  const a = (angle * Math.PI) / 180;
  const dx = Math.cos(a) / 2;
  const dy = Math.sin(a) / 2;
  return { x1: r3(0.5 - dx), y1: r3(0.5 - dy), x2: r3(0.5 + dx), y2: r3(0.5 + dy) };
}

export function gradientNode(id: string, g: Gradient): SvgNode {
  const stops = g.stops.map((stop): SvgNode => {
    const [c, alpha] = splitAlpha(stop.color);
    return {
      tag: "stop",
      attrs: { offset: r3(stop.offset), stopColor: c, ...(alpha < 1 && { stopOpacity: alpha }) },
    };
  });
  return g.kind === "linear"
    ? { tag: "linearGradient", attrs: { id, ...gradientEnds(g.angle) }, children: stops }
    : {
        tag: "radialGradient",
        attrs: { id, cx: r3(g.cx ?? 0.5), cy: r3(g.cy ?? 0.5), r: r3(g.r ?? 0.5) },
        children: stops,
      };
}

const channels = (hex: string) => {
  const h = hex.slice(1);
  const full = h.length <= 4 ? h.replace(/./g, "$&$&") : h;
  const n = (i: number) => Number.parseInt(full.slice(i, i + 2), 16);
  return [n(0), n(2), n(4), full.length === 8 ? n(6) : 255];
};

/** The gradient's color at a point along it, for a new stop that doesn't change how it looks. */
export function colorAt(g: Gradient, offset: number): string {
  const stops = g.stops;
  const after = stops.findIndex((s) => s.offset >= offset);
  if (after <= 0) return stops[after < 0 ? stops.length - 1 : 0]!.color;
  const a = stops[after - 1]!;
  const b = stops[after]!;
  const t = b.offset === a.offset ? 0 : (offset - a.offset) / (b.offset - a.offset);
  const ca = channels(a.color);
  const cb = channels(b.color);
  const mixed = ca.map((v, i) => Math.round(v + (cb[i]! - v) * t));
  const h = (v: number) => v.toString(16).padStart(2, "0");
  return `#${h(mixed[0]!)}${h(mixed[1]!)}${h(mixed[2]!)}${mixed[3]! < 255 ? h(mixed[3]!) : ""}`;
}

/** A gradient as CSS, for swatches. */
export function gradientCss(g: Gradient, angle = g.angle): string {
  const stops = g.stops.map((s) => `${s.color} ${r3(s.offset * 100)}%`).join(", ");
  return g.kind === "linear"
    ? `linear-gradient(${r3(angle + 90)}deg, ${stops})`
    : `radial-gradient(circle, ${stops})`;
}

/**
 * The shape's SVG. A stroke inside or outside the edge is drawn twice as wide and cut to the
 * shape (inside) or masked away from it (outside), so the outline keeps its width either way.
 * `prefix` keeps the ids apart when several pictures share a page.
 */
export function shapeNodes(s: Shape, prefix = ""): ShapeNodes {
  const uid = `${prefix}${s.id}`;
  const defs: SvgNode[] = [];
  let fill = hasFill(s) ? s.fill : "none";
  if (s.gradient && hasFill(s)) {
    defs.push(gradientNode(`${uid}-fill`, s.gradient));
    fill = `url(#${uid}-fill)`;
  }
  const g = geometry(s);
  const outer: Record<string, string | number> = {
    ...(s.opacity < 1 && { opacity: r3(s.opacity) }),
  };
  if (s.rotation) {
    const [cx, cy] = centerOf(s);
    outer.transform = `rotate(${r3(s.rotation)} ${r3(cx)} ${r3(cy)})`;
  }
  const textFallback =
    s.kind === "text" && s.fill === "none" && s.stroke === "none" && !s.gradient
      ? { fill: "#000000" }
      : {};
  const align = s.strokeAlign ?? "center";
  const aligned = align !== "center" && isClosed(s) && s.stroke !== "none" && s.strokeWidth > 0;
  if (!aligned)
    return {
      defs,
      node: {
        tag: g.tag,
        attrs: {
          ...g.attrs,
          ...(s.kind !== "image" && {
            fill,
            stroke: s.stroke,
            strokeWidth: r3(s.strokeWidth),
          }),
          ...outer,
          ...textFallback,
        },
        children: g.children,
      },
    };
  const wide = r3(s.strokeWidth * 2);
  const strokeAttrs: Record<string, string | number> = {
    ...g.attrs,
    fill: "none",
    stroke: s.stroke,
    strokeWidth: wide,
  };
  if (align === "inside") {
    defs.push({ tag: "clipPath", attrs: { id: `${uid}-clip` }, children: [g] });
    strokeAttrs.clipPath = `url(#${uid}-clip)`;
  } else {
    const b = boundsOf(s);
    const pad = s.strokeWidth * 2 + 1;
    const box = {
      x: r3(b.x - pad),
      y: r3(b.y - pad),
      width: r3(b.w + pad * 2),
      height: r3(b.h + pad * 2),
    };
    defs.push({
      tag: "mask",
      attrs: { id: `${uid}-mask`, maskUnits: "userSpaceOnUse", ...box },
      children: [
        { tag: "rect", attrs: { ...box, fill: "#ffffff" } },
        { tag: g.tag, attrs: { ...g.attrs, fill: "#000000" } },
      ],
    });
    strokeAttrs.mask = `url(#${uid}-mask)`;
  }
  return {
    defs,
    node: {
      tag: "g",
      attrs: outer,
      children: [
        { tag: g.tag, attrs: { ...g.attrs, fill, stroke: "none" } },
        { tag: g.tag, attrs: strokeAttrs },
      ],
    },
  };
}

// SVG attributes that keep their camel case in the file.
const CAMEL = new Set([
  "viewBox",
  "preserveAspectRatio",
  "gradientUnits",
  "gradientTransform",
  "maskUnits",
  "maskContentUnits",
  "clipPathUnits",
]);
const kebab = (name: string) =>
  CAMEL.has(name) ? name : name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
export const escapeXml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!,
  );

export function nodeSvg(node: SvgNode | string): string {
  if (typeof node === "string") return escapeXml(node);
  const at = Object.entries(node.attrs)
    .map(([k, v]) => ` ${kebab(k)}="${escapeXml(String(v))}"`)
    .join("");
  if (!node.children?.length) return `<${node.tag}${at}/>`;
  return `<${node.tag}${at}>${node.children.map(nodeSvg).join("")}</${node.tag}>`;
}

/** The SVG file for a picture, with its shapes inside to edit again. Hidden shapes aren't drawn. */
export function writeSvg(doc: VectorDoc): string {
  const clean = parseDoc(doc)!;
  const meta = toBase64(JSON.stringify(clean));
  const backdrop = clean.backdrop
    ? `<image href="${clean.backdrop}" width="${clean.width}" height="${clean.height}" preserveAspectRatio="none"/>`
    : "";
  const defs: SvgNode[] = [];
  const draw = (node: VectorNode): SvgNode[] => {
    if ("group" in node) {
      const children = node.group.hidden ? [] : node.children.flatMap(draw);
      return children.length ? [{ tag: "g", attrs: {}, children }] : [];
    }
    if (node.shape.hidden) return [];
    const drawn = shapeNodes(node.shape);
    defs.push(...drawn.defs);
    return [drawn.node];
  };
  const drawnNodes = treeOf(clean).flatMap(draw);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${clean.width}" height="${clean.height}" viewBox="0 0 ${clean.width} ${clean.height}">`,
    `${META_OPEN}${meta}</metadata>`,
    defs.length ? `<defs>${defs.map(nodeSvg).join("")}</defs>` : "",
    backdrop,
    ...drawnNodes.map(nodeSvg),
    "</svg>",
  ].join("");
}

const KIND_NAMES: Record<ShapeKind, string> = {
  rect: "Rectangle",
  ellipse: "Ellipse",
  line: "Line",
  path: "Freehand",
  curve: "Path",
  text: "Text",
  image: "Image",
};

/** The name the layers list shows. */
export function shapeName(s: Shape): string {
  if (s.name) return s.name;
  if (s.kind === "text" && s.text.trim()) return s.text.trim().split("\n")[0]!.slice(0, 40);
  return KIND_NAMES[s.kind];
}

export const groupName = (g: ShapeGroup) => g.name || "Group";

export const emptyDoc = (width: number, height: number): VectorDoc => ({
  width,
  height,
  shapes: [],
});

/** The segments with every point passed through `map`. */
export function mapSegments(
  segments: Segment[],
  map: (x: number, y: number) => [number, number],
): Segment[] {
  return segments.map((seg) => {
    const [c, ...n] = seg;
    const out: number[] = [];
    for (let i = 0; i < n.length; i += 2) out.push(...map(n[i]!, n[i + 1]!));
    return [c, ...out] as Segment;
  });
}

/** The shape moved by dx, dy. */
export function moved(s: Shape, dx: number, dy: number): Shape {
  switch (s.kind) {
    case "line":
      return { ...s, x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy };
    case "path":
      return { ...s, points: s.points.map(([x, y]) => [x + dx, y + dy]) };
    case "curve":
      return { ...s, segments: mapSegments(s.segments, (x, y) => [x + dx, y + dy]) };
    default:
      return { ...s, x: s.x + dx, y: s.y + dy };
  }
}

/** The shape stretched from its old bounds into new ones. */
export function resized(
  s: Shape,
  from: { x: number; y: number; w: number; h: number },
  to: { x: number; y: number; w: number; h: number },
): Shape {
  const sx = from.w ? to.w / from.w : 1;
  const sy = from.h ? to.h / from.h : 1;
  const mapX = (x: number) => to.x + (x - from.x) * sx;
  const mapY = (y: number) => to.y + (y - from.y) * sy;
  switch (s.kind) {
    case "rect":
    case "ellipse":
    case "image":
      return { ...s, x: mapX(s.x), y: mapY(s.y), w: Math.abs(s.w * sx), h: Math.abs(s.h * sy) };
    case "curve":
      return { ...s, segments: mapSegments(s.segments, (x, y) => [mapX(x), mapY(y)]) };
    case "line":
      return { ...s, x1: mapX(s.x1), y1: mapY(s.y1), x2: mapX(s.x2), y2: mapY(s.y2) };
    case "path":
      return { ...s, points: s.points.map(([x, y]) => [mapX(x), mapY(y)]) };
    case "text":
      return { ...s, x: mapX(s.x), y: mapY(s.y), size: Math.max(1, s.size * Math.abs(sy)) };
  }
}

export const snapValue = (v: number, grid: number) => (grid > 0 ? Math.round(v / grid) * grid : v);

import { anchorPoint, modifiersOf, type PropValue, type SceneNode } from "./model.ts";
import { DEFAULT_LAYER } from "./layers.ts";

export type Point = [x: number, y: number];
type Props = Record<string, PropValue>;

export const COLLIDER_SHAPES = ["box", "circle", "polygon"] as const;
const CIRCLE_POINTS = 24;

export const hasCollider = (node: SceneNode) => modifiersOf(node).includes("Collider");

const num = (value: PropValue | undefined, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

/** The node's own box, unscaled: its size, and its middle measured from its position. */
export function bodyBox(node: SceneNode, p: Props) {
  const sized = node.type === "Shape2D" || node.type === "Mask2D";
  const side = (name: string) =>
    node.type === "Sprite" ? num(p.size, 0) : sized ? num(p[name], 0) : 0;
  const w = side("width");
  const h = side("height");
  const anchor = anchorPoint(p.anchor);
  return { w, h, cx: (0.5 - anchor.x) * w, cy: (0.5 - anchor.y) * h };
}

/** The collision layer a collider is on, and the ones it hits; null hits them all. */
export interface Meets {
  layer: string;
  hits: ReadonlySet<string> | null;
}

export function meetsOf(p: Props, layers: readonly string[]): Meets {
  const layer = String(p["collider.layer"] ?? "");
  const hits = p["collider.hits"];
  return {
    layer: layers.includes(layer) ? layer : DEFAULT_LAYER,
    hits: Array.isArray(hits) && hits.length ? new Set(hits.map(String)) : null,
  };
}

/** Whether two colliders can touch: each has to hit the other's layer. */
export const canMeet = (a: Meets, b: Meets) =>
  (!a.hits || a.hits.has(b.layer)) && (!b.hits || b.hits.has(a.layer));

/** The collider's box in the node's space: auto sizes fit the node's box. */
export function colliderBox(node: SceneNode, p: Props) {
  const body = bodyBox(node, p);
  return {
    cx: body.cx + num(p["collider.x"], 0),
    cy: body.cy + num(p["collider.y"], 0),
    w: Math.max(0, num(p["collider.width"], body.w)),
    h: Math.max(0, num(p["collider.height"], body.h)),
  };
}

export const boxCorners = (w: number, h: number): Point[] => [
  [-w / 2, -h / 2],
  [w / 2, -h / 2],
  [w / 2, h / 2],
  [-w / 2, h / 2],
];

export function parsePoints(list: PropValue | undefined): Point[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((s) => s.split(",").map((n) => Number(n.trim())))
    .filter((xy): xy is Point => xy.length === 2 && xy.every(Number.isFinite));
}

const tidy = (n: number) => Math.round(n * 100) / 100;

export const formatPoint = ([x, y]: Point) => `${tidy(x)},${tidy(y)}`;

/** A polygon's points around its middle; fewer than 3 points means the collider's box. */
export function polygonPoints(node: SceneNode, p: Props): Point[] {
  const points = parsePoints(p["collider.points"]);
  if (points.length >= 3) return points;
  const box = colliderBox(node, p);
  return boxCorners(box.w, box.h);
}

/** The collider's outline in the node's space, before its scale and rotation. */
export function colliderOutline(node: SceneNode, p: Props): Point[] {
  const box = colliderBox(node, p);
  const shape = String(p["collider.shape"] ?? "box");
  const around = (points: Point[]) => points.map(([x, y]): Point => [box.cx + x, box.cy + y]);
  if (shape === "polygon") return around(polygonPoints(node, p));
  if (shape === "circle")
    return around(
      Array.from({ length: CIRCLE_POINTS }, (_, i): Point => {
        const a = (i / CIRCLE_POINTS) * Math.PI * 2;
        return [(Math.cos(a) * box.w) / 2, (Math.sin(a) * box.h) / 2];
      }),
    );
  return around(boxCorners(box.w, box.h));
}

/** Points in the node's space placed in its parent's: scaled, turned, then moved to (x, y). */
export function place(points: Point[], p: Props, x: number, y: number): Point[] {
  const sx = num(p.scaleX, 1);
  const sy = num(p.scaleY, 1);
  const r = (num(p.rotation, 0) * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return points.map(([px, py]): Point => {
    const [qx, qy] = [px * sx, py * sy];
    return [x + qx * cos - qy * sin, y + qx * sin + qy * cos];
  });
}

/** What collides: the collider's outline, or the node's box without one, at (x, y). */
export function shapeAt(node: SceneNode, p: Props, x: number, y: number): Point[] {
  if (hasCollider(node)) return place(colliderOutline(node, p), p, x, y);
  const body = bodyBox(node, p);
  return place(
    boxCorners(body.w, body.h).map(([px, py]): Point => [px + body.cx, py + body.cy]),
    p,
    x,
    y,
  );
}

export function bounds(points: Point[]) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const [x, y] of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return points.length ? { left, top, right, bottom } : { left: 0, top: 0, right: 0, bottom: 0 };
}

/** How far the shape reaches from the node's position on each side. */
export function reach(node: SceneNode, p: Props) {
  const b = bounds(shapeAt(node, p, 0, 0));
  return { left: -b.left, right: b.right, top: -b.top, bottom: b.bottom };
}

const cross = (o: Point, a: Point, b: Point) =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function segmentsMeet(a: Point, b: Point, c: Point, d: Point) {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0)))
    return true;
  const on = (p: Point, q: Point, r: Point) =>
    Math.min(p[0], q[0]) <= r[0] &&
    r[0] <= Math.max(p[0], q[0]) &&
    Math.min(p[1], q[1]) <= r[1] &&
    r[1] <= Math.max(p[1], q[1]);
  return (
    (d1 === 0 && on(c, d, a)) ||
    (d2 === 0 && on(c, d, b)) ||
    (d3 === 0 && on(a, b, c)) ||
    (d4 === 0 && on(a, b, d))
  );
}

export function inside([x, y]: Point, poly: Point[]) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Whether two outlines touch or overlap; either can be concave. */
export function overlaps(a: Point[], b: Point[]): boolean {
  if (a.length < 2 || b.length < 2) return false;
  const ba = bounds(a);
  const bb = bounds(b);
  if (ba.right < bb.left || bb.right < ba.left || ba.bottom < bb.top || bb.bottom < ba.top)
    return false;
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++)
      if (segmentsMeet(a[i]!, a[(i + 1) % a.length]!, b[j]!, b[(j + 1) % b.length]!)) return true;
  return inside(a[0]!, b) || inside(b[0]!, a);
}

const area = (poly: Point[]) =>
  poly.reduce((sum, [x, y], i) => {
    const [nx, ny] = poly[(i + 1) % poly.length]!;
    return sum + x * ny - nx * y;
  }, 0) / 2;

function isConvex(poly: Point[]) {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const c = cross(poly[i]!, poly[(i + 1) % poly.length]!, poly[(i + 2) % poly.length]!);
    if (c === 0) continue;
    if (sign && Math.sign(c) !== sign) return false;
    sign = Math.sign(c);
  }
  return true;
}

/** Convex pieces of a polygon: itself if it's convex, else its triangles (ear clipping). */
export function convexPieces(poly: Point[]): Point[][] {
  if (poly.length < 3 || isConvex(poly)) return [poly];
  const pts = area(poly) < 0 ? [...poly].reverse() : [...poly];
  const out: Point[][] = [];
  let guard = pts.length * pts.length;
  while (pts.length > 3 && guard-- > 0) {
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[(i + pts.length - 1) % pts.length]!;
      const cur = pts[i]!;
      const next = pts[(i + 1) % pts.length]!;
      if (cross(prev, cur, next) <= 0) continue;
      const tri: Point[] = [prev, cur, next];
      if (pts.some((p) => p !== prev && p !== cur && p !== next && inside(p, tri))) continue;
      out.push(tri);
      pts.splice(i, 1);
      break;
    }
  }
  if (pts.length === 3) out.push(pts);
  return out;
}

/** The shortest push that moves convex `a` out of convex `b`, as a direction and a distance. */
function separation(a: Point[], b: Point[]) {
  let best: { nx: number; ny: number; depth: number } | null = null;
  const center = (poly: Point[]) =>
    poly.reduce<Point>((c, [x, y]) => [c[0] + x / poly.length, c[1] + y / poly.length], [0, 0]);
  const ca = center(a);
  const cb = center(b);
  for (const poly of [a, b])
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i]!;
      const [x2, y2] = poly[(i + 1) % poly.length]!;
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (!len) continue;
      let nx = (y2 - y1) / len;
      let ny = -(x2 - x1) / len;
      const project = (p: Point[]) => {
        let min = Infinity;
        let max = -Infinity;
        for (const [x, y] of p) {
          const d = x * nx + y * ny;
          min = Math.min(min, d);
          max = Math.max(max, d);
        }
        return { min, max };
      };
      const pa = project(a);
      const pb = project(b);
      const depth = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
      if (depth <= 0) return null;
      if (!best || depth < best.depth) {
        if ((ca[0] - cb[0]) * nx + (ca[1] - cb[1]) * ny < 0) [nx, ny] = [-nx, -ny];
        best = { nx, ny, depth };
      }
    }
  return best;
}

/** The deepest push out of `solid` for `body`, or null when they don't overlap. Either can be concave. */
export function pushOut(body: Point[], solid: Point[]) {
  let best: { nx: number; ny: number; depth: number } | null = null;
  for (const a of convexPieces(body))
    for (const b of convexPieces(solid)) {
      const s = separation(a, b);
      if (s && (!best || s.depth > best.depth)) best = s;
    }
  return best;
}

import { boundsOf, mapSegments, moved, type Shape } from "../../../project/vector.ts";
import type { Box } from "@sprocket/ui/lib/canvas-box";

/** What a drag shows until it ends, drawn without rendering the rest of the editor. */
export interface VectorDraft {
  shapes?: Shape[];
  marquee?: Box;
  picked?: string[];
  /** The size of what's drawn or resized, or the angle it's turned to. */
  label?: string;
  canvas?: Box;
  /** Lines a drag has landed on. */
  xs?: number[];
  ys?: number[];
}

/** The shape under a point, in front of the others. The top element of a text is one of its lines. */
export const shapeAt = (doc: Pick<Document, "elementsFromPoint">, x: number, y: number) =>
  doc
    .elementsFromPoint(x, y)
    .map((el) => el.closest("[data-shape]")?.getAttribute("data-shape"))
    .find((id) => !!id);

/** The shape mirrored inside a box. Text and images change places but stay readable. */
export function mirrored(s: Shape, box: Box, across: boolean): Shape {
  const x = (n: number) => (across ? box.x * 2 + box.w - n : n);
  const y = (n: number) => (across ? n : box.y * 2 + box.h - n);
  const rotation = s.rotation ? -s.rotation : 0;
  const gradient = s.gradient && {
    gradient: {
      ...s.gradient,
      angle: ((across ? 540 : 360) - s.gradient.angle) % 360,
      ...(across && s.gradient.cx !== undefined && { cx: 1 - s.gradient.cx }),
      ...(!across && s.gradient.cy !== undefined && { cy: 1 - s.gradient.cy }),
    },
  };
  switch (s.kind) {
    case "line":
      return { ...s, x1: x(s.x1), y1: y(s.y1), x2: x(s.x2), y2: y(s.y2), rotation };
    case "path":
      return { ...s, ...gradient, points: s.points.map(([a, b]) => [x(a), y(b)]), rotation };
    case "curve":
      return {
        ...s,
        ...gradient,
        segments: mapSegments(s.segments, (a, b) => [x(a), y(b)]),
        rotation,
      };
    case "text": {
      const b = boundsOf(s);
      const moves = moved(s, across ? x(b.x) - b.w - b.x : 0, across ? 0 : y(b.y) - b.h - b.y);
      return { ...moves, rotation };
    }
    default:
      return {
        ...s,
        ...gradient,
        x: across ? x(s.x) - s.w : s.x,
        y: across ? s.y : y(s.y) - s.h,
        rotation,
      };
  }
}

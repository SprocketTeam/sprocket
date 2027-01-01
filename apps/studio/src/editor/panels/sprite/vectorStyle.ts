import { parseCssColor } from "@sprocket/ui/lib/css-color";
import { hexOf, rgbaOf } from "../../../project/paint.ts";
import { hasFill, type Shape } from "../../../project/vector.ts";
import type { VectorStyle } from "./toolStyles.ts";

export const normalColor = (value: string) => {
  if (!value.trim()) return "none";
  const parsed = parseCssColor(value);
  return parsed ? hexOf(rgbaOf(parsed)) : "none";
};

/** The style inputs as a shape has them. */
export function styleOf(s: Shape): Partial<VectorStyle> {
  return {
    fill: s.fill === "none" ? "" : s.fill,
    gradient: s.gradient,
    stroke: s.stroke === "none" ? "" : s.stroke,
    strokeWidth: s.strokeWidth,
    strokeAlign: s.strokeAlign ?? "center",
    ...(s.kind === "rect" && { radius: s.radius }),
    ...(s.kind === "text" && { font: s.font, fontSize: s.size }),
  };
}

export function restyled(s: Shape, patch: Partial<VectorStyle>): Shape {
  const next = { ...s } as Shape;
  if ("fill" in patch) next.fill = normalColor(patch.fill ?? "");
  if ("gradient" in patch) {
    if (patch.gradient && hasFill(s)) next.gradient = patch.gradient;
    else delete next.gradient;
  }
  if ("stroke" in patch) next.stroke = normalColor(patch.stroke ?? "");
  if (patch.strokeWidth !== undefined) next.strokeWidth = patch.strokeWidth;
  if (patch.strokeAlign) {
    if (patch.strokeAlign === "center") delete next.strokeAlign;
    else next.strokeAlign = patch.strokeAlign;
  }
  if (next.kind === "rect" && patch.radius !== undefined) next.radius = patch.radius;
  if (next.kind === "text") {
    if (patch.font) next.font = patch.font;
    if (patch.fontSize !== undefined) next.size = patch.fontSize;
  }
  return next;
}

/** Every color the shapes use, in the order they first show, back to front. */
export function shapeColors(shapes: readonly Shape[], limit: number): string[] {
  const colors = new Set<string>();
  for (const s of shapes) {
    if (s.gradient) for (const stop of s.gradient.stops) colors.add(stop.color);
    else if (s.fill !== "none") colors.add(s.fill);
    if (s.stroke !== "none" && s.strokeWidth > 0) colors.add(s.stroke);
  }
  return [...colors].slice(0, limit);
}

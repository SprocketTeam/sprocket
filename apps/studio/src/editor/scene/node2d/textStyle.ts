import type { PropValue } from "../../../project/model.ts";
import { fontFamily } from "../../../project/fonts.ts";

const WEIGHT: Record<string, number> = { normal: 400, medium: 500, semibold: 600, bold: 700 };

// Copies of the text in rings around it: a text stroke has sharp joins, which spike on some letters.
export function outlineShadows(width: number, color: string): string {
  const shadows: string[] = [];
  const rings = Math.min(8, Math.ceil(width / 2));
  for (let ring = 1; ring <= rings; ring++) {
    const r = (width * ring) / rings;
    const copies = Math.min(48, Math.max(8, Math.ceil((2 * Math.PI * r) / 1.5)));
    for (let i = 0; i < copies; i++) {
      const at = (i / copies) * 2 * Math.PI;
      shadows.push(
        `${+(Math.cos(at) * r).toFixed(2)}px ${+(Math.sin(at) * r).toFixed(2)}px ${color}`,
      );
    }
  }
  return shadows.join(", ");
}

/** Whether its outline goes on a copy of the text behind it. Drawn with the text, a line's outline covers the line above. */
export const hasOutline = (p: Record<string, PropValue>) => Number(p.outlineWidth) > 0;

/** With `part`, only the copy behind that has the outline and the shadow, or only the letters over it. */
export function text2DStyle(
  p: Record<string, PropValue>,
  part?: "outline" | "letters",
): React.CSSProperties {
  const wrap = p.wrap === true;
  const outline = Number(p.outlineWidth) || 0;
  const [shadowX, shadowY] = [Number(p.shadowX) || 0, Number(p.shadowY) || 0];
  const outlineColor = String(p.outlineColor || "#000000");
  return {
    fontFamily: fontFamily(p.font),
    fontSize: Number(p.size),
    letterSpacing: Number(p.letterSpacing) || undefined,
    ...(outline > 0 && part !== "letters" && { textShadow: outlineShadows(outline, outlineColor) }),
    ...((shadowX || shadowY) &&
      part !== "letters" && {
        filter: `drop-shadow(${shadowX}px ${shadowY}px 0 ${String(p.shadowColor || "#000000")})`,
      }),
    color: part === "outline" ? outlineColor : String(p.color),
    fontWeight: WEIGHT[String(p.fontWeight)] ?? 600,
    lineHeight: typeof p.lineHeight === "number" ? p.lineHeight : undefined,
    textAlign:
      p.horizontalAlign === "center" || p.horizontalAlign === "right" ? p.horizontalAlign : "left",
    whiteSpace: wrap ? "pre-wrap" : "pre",
    overflowWrap: wrap ? "break-word" : undefined,
    maxWidth: wrap ? Math.max(1, Number(p.maxWidth) || 1) : undefined,
    width: wrap ? "max-content" : undefined,
  };
}

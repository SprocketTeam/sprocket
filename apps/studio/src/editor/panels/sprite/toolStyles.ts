import { kept } from "../../../hot.ts";
import type { Pixels } from "../../../project/sheetCutter.ts";
import type { Font, Gradient, StrokeAlign } from "../../../project/vector.ts";
import type { Grouped } from "../../../project/vectorGroups.ts";

// Each tool keeps its own inputs for the session, across pictures and both modes' remounts.

export type VectorTool = "rect" | "ellipse" | "line" | "pen" | "text";

export interface VectorStyle {
  /** A color, or "" for none. */
  fill: string;
  gradient?: Gradient;
  stroke: string;
  strokeWidth: number;
  strokeAlign: StrokeAlign;
  radius: number;
  font: Font;
  fontSize: number;
}

const vectorBase: VectorStyle = {
  fill: "#4f9cf9",
  stroke: "#1e293b",
  strokeWidth: 2,
  strokeAlign: "center",
  radius: 0,
  font: "sans-serif",
  fontSize: 16,
};

export const vectorStyles: Record<VectorTool, VectorStyle> = kept(
  import.meta.hot,
  "vectorStyles",
  () => ({
    rect: { ...vectorBase },
    ellipse: { ...vectorBase },
    line: { ...vectorBase, fill: "" },
    pen: { ...vectorBase, fill: "" },
    text: { ...vectorBase, fill: "#000000", stroke: "", strokeWidth: 0 },
  }),
);

export type BitmapTool = "brush" | "eraser" | "fill" | "line" | "rectangle" | "ellipse" | "text";

export interface BitmapStyle {
  color: string;
  size: number;
  filled: boolean;
  /** 0 to 100. */
  tolerance: number;
  contiguous: boolean;
  antialias: boolean;
  /** The bucket looks at every visible layer, not just the one it paints. */
  sampleAll: boolean;
  font: Font;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  sharp: boolean;
}

const bitmapBase: BitmapStyle = {
  color: "#000000",
  size: 1,
  filled: false,
  tolerance: 10,
  contiguous: true,
  antialias: true,
  sampleAll: false,
  font: "sans-serif",
  fontSize: 12,
  bold: false,
  italic: false,
  sharp: true,
};

export const bitmapStyles: Record<BitmapTool, BitmapStyle> = kept(
  import.meta.hot,
  "bitmapStyles",
  () => ({
    brush: { ...bitmapBase },
    eraser: { ...bitmapBase, size: 4 },
    fill: { ...bitmapBase },
    line: { ...bitmapBase },
    rectangle: { ...bitmapBase },
    ellipse: { ...bitmapBase },
    text: { ...bitmapBase },
  }),
);

export function setVectorStyle(tool: VectorTool, style: VectorStyle) {
  vectorStyles[tool] = style;
}

export function setBitmapStyle(tool: BitmapTool, style: BitmapStyle) {
  bitmapStyles[tool] = style;
}

/** Choices kept across pictures for the session: grids, snapping, and what was copied. */
export const spriteSession = kept(import.meta.hot, "spriteSession", () => ({
  snapOn: false,
  snapSize: 4,
  showGrid: false,
  grid: 0,
  /** The tool the color picker hands its color to. */
  lastPaint: "brush" as BitmapTool,
  copied: { shapes: [] } as Grouped,
  /** The copied pixels, and where they came from. */
  pixels: null as Pixels | null,
  pixelsAt: { x: 0, y: 0 },
}));

export function remember<K extends keyof typeof spriteSession>(
  key: K,
  value: (typeof spriteSession)[K],
) {
  spriteSession[key] = value;
}

import type { Rgba } from "../../../project/paint.ts";
import type { Pixels } from "../../../project/sheetCutter.ts";
import type { Font } from "../../../project/vector.ts";

export interface TextStyle {
  font: Font;
  size: number;
  bold: boolean;
  italic: boolean;
  color: Rgba;
  /** Each pixel fully painted or not at all, for pixel art. */
  sharp: boolean;
}

/** The text drawn alone on a clear picture the given size, its top-left at x, y. */
export function textPixels(
  width: number,
  height: number,
  x: number,
  y: number,
  text: string,
  style: TextStyle,
): Pixels {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  const [r, gr, b, a] = style.color;
  g.font = `${style.italic ? "italic " : ""}${style.bold ? "bold " : ""}${style.size}px ${style.font}`;
  g.textBaseline = "top";
  g.fillStyle = `rgb(${r} ${gr} ${b})`;
  text.split("\n").forEach((line, i) => g.fillText(line, x, y + i * style.size * 1.2));
  const { data } = g.getImageData(0, 0, width, height);
  for (let i = 0; i < data.length; i += 4) {
    const coverage = data[i + 3]! / 255;
    if (style.sharp) {
      const on = coverage >= 0.5;
      data.set(on ? [r, gr, b, a] : [0, 0, 0, 0], i);
    } else data.set([r, gr, b, Math.round(coverage * a)], i);
  }
  return { width, height, data };
}

/** Focuses a text box a frame later, after the click that made it has done its own focusing. */
export function focusSoon(el: HTMLInputElement | null) {
  if (el) requestAnimationFrame(() => el.focus());
}

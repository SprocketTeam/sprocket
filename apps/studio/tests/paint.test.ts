import { describe, expect, test } from "vite-plus/test";
import {
  boxOf,
  composite,
  copyPixels,
  ellipse,
  extract,
  flipped,
  floodFill,
  linePoints,
  paste,
  pixelAt,
  rectangle,
  smartFill,
  squareEnd,
  Stroke,
  type Rgba,
} from "../src/project/paint.ts";
import { makePixels, type Pixels } from "../src/project/sheetCutter.ts";

const RED: Rgba = [255, 0, 0, 255];
const HALF_BLUE: Rgba = [0, 0, 255, 128];

const painted = (px: Pixels) => {
  const out: string[] = [];
  for (let y = 0; y < px.height; y++) {
    let row = "";
    for (let x = 0; x < px.width; x++) row += pixelAt(px, x, y)[3] ? "#" : ".";
    out.push(row);
  }
  return out;
};

const stroke = (px: Pixels, color = RED, erase = false) =>
  new Stroke(px, copyPixels(px), color, erase);

describe("lines and brushes", () => {
  test("a line visits every pixel from end to end", () => {
    const points: [number, number][] = [];
    linePoints(0, 0, 3, 1, (x, y) => points.push([x, y]));
    expect(points[0]).toEqual([0, 0]);
    expect(points.at(-1)).toEqual([3, 1]);
    expect(points).toHaveLength(4);
  });

  test("a translucent stroke paints each pixel once", () => {
    const px = makePixels(5, 1);
    const s = stroke(px, HALF_BLUE);
    s.line(0, 0, 4, 0, 3);
    s.line(4, 0, 0, 0, 3);
    expect(pixelAt(px, 2, 0)).toEqual(HALF_BLUE);
  });

  test("the eraser clears", () => {
    const px = makePixels(3, 3);
    stroke(px).dab(1, 1, 3);
    stroke(px, RED, true).dab(1, 1, 1);
    expect(painted(px)).toEqual(["###", "#.#", "###"]);
  });

  test("a big dab is round", () => {
    const px = makePixels(5, 5);
    stroke(px).dab(2, 2, 5);
    expect(painted(px)[0]).not.toBe("#####");
    expect(painted(px)[2]).toBe("#####");
  });
});

describe("shapes", () => {
  test("rectangle outline and fill", () => {
    const outline = makePixels(4, 3);
    rectangle(stroke(outline), boxOf(0, 0, 3, 2), false, 1);
    expect(painted(outline)).toEqual(["####", "#..#", "####"]);
    const filled = makePixels(4, 3);
    rectangle(stroke(filled), boxOf(3, 2, 0, 0), true, 1);
    expect(painted(filled)).toEqual(["####", "####", "####"]);
  });

  test("an ellipse outline is closed and symmetric", () => {
    const px = makePixels(9, 7);
    ellipse(stroke(px), boxOf(0, 0, 8, 6), false, 1);
    const rows = painted(px);
    expect(rows.every((r) => r === r.split("").reverse().join(""))).toBe(true);
    expect(rows[0]).toBe(rows[6]);
    expect(rows[3]!.startsWith("#")).toBe(true);
    floodFill(px, 4, 3, RED);
    expect(pixelAt(px, 0, 0)[3]).toBe(0);
  });

  test("Shift makes a square from the longer side", () => {
    expect(squareEnd(0, 0, 5, -2)).toEqual({ x: 5, y: -5 });
  });
});

describe("fill and selections", () => {
  test("flood fill stays inside the outline", () => {
    const px = makePixels(5, 5);
    rectangle(stroke(px), boxOf(0, 0, 4, 4), false, 1);
    expect(floodFill(px, 2, 2, [0, 255, 0, 255])).toBe(true);
    expect(pixelAt(px, 2, 2)).toEqual([0, 255, 0, 255]);
    expect(pixelAt(px, 0, 0)).toEqual(RED);
    expect(floodFill(px, 2, 2, [0, 255, 0, 255])).toBe(false);
  });

  test("tolerance takes in near colors", () => {
    const px = makePixels(2, 1);
    px.data.set([100, 100, 100, 255], 0);
    px.data.set([104, 100, 100, 255], 4);
    floodFill(px, 0, 0, RED, 0);
    expect(pixelAt(px, 1, 0)).toEqual([104, 100, 100, 255]);
    floodFill(px, 0, 0, [0, 0, 0, 255], 300);
    expect(pixelAt(px, 1, 0)).toEqual([0, 0, 0, 255]);
  });

  test("extract, paste and flip", () => {
    const px = makePixels(3, 1);
    stroke(px).plot(0, 0);
    const piece = extract(px, { x: 0, y: 0, w: 1, h: 1 });
    paste(px, piece, 2, 0);
    expect(painted(px)).toEqual(["#.#"]);
    expect(painted(flipped(makeLeft(), true))).toEqual(["..#"]);
  });
});

function makeLeft() {
  const px = makePixels(3, 1);
  stroke(px).plot(0, 0);
  return px;
}

describe("the bucket", () => {
  const opts = { tolerance: 0, contiguous: true, antialias: false };
  const strip = (...colors: Rgba[]) => {
    const px = makePixels(colors.length, 1);
    colors.forEach((c, i) => px.data.set(c, i * 4));
    return px;
  };

  test("contiguous stops at a wall; global fills every match", () => {
    const px = strip([0, 0, 0, 0], RED, [0, 0, 0, 0]);
    smartFill(px, 0, 0, [0, 255, 0, 255], opts);
    expect(pixelAt(px, 2, 0)[3]).toBe(0);
    smartFill(px, 2, 0, [0, 0, 255, 255], { ...opts, contiguous: false });
    expect(pixelAt(px, 2, 0)).toEqual([0, 0, 255, 255]);
    expect(pixelAt(px, 0, 0)).toEqual([0, 255, 0, 255]);
  });

  test("tolerance takes in near colors", () => {
    const px = strip([100, 100, 100, 255], [110, 100, 100, 255]);
    smartFill(px, 0, 0, RED, { ...opts, tolerance: 5 });
    expect(pixelAt(px, 1, 0)).toEqual([110, 100, 100, 255]);
    const wide = strip([100, 100, 100, 255], [110, 100, 100, 255]);
    smartFill(wide, 0, 0, [0, 0, 0, 255], { ...opts, tolerance: 20 });
    expect(pixelAt(wide, 1, 0)).toEqual([0, 0, 0, 255]);
  });

  test("antialiasing fills under a soft edge instead of leaving a halo", () => {
    // Empty, a half-covered red edge pixel, then solid red.
    const px = strip([0, 0, 0, 0], [255, 0, 0, 128], RED);
    smartFill(px, 0, 0, [0, 0, 255, 255], { ...opts, antialias: true });
    const edge = pixelAt(px, 1, 0);
    expect(edge[3]).toBe(255);
    expect(edge[0]).toBeGreaterThan(100);
    expect(edge[2]).toBeGreaterThan(100);
    expect(pixelAt(px, 2, 0)).toEqual(RED);
  });

  test("sampling all layers fills by what shows, on the layer painted", () => {
    const lines = strip([0, 0, 0, 0], RED, [0, 0, 0, 0]);
    const paint = makePixels(3, 1);
    smartFill(paint, 0, 0, [0, 0, 255, 255], opts, composite([paint, lines], 3, 1));
    expect(pixelAt(paint, 0, 0)).toEqual([0, 0, 255, 255]);
    expect(pixelAt(paint, 2, 0)[3]).toBe(0);
    expect(pixelAt(lines, 0, 0)[3]).toBe(0);
  });
});

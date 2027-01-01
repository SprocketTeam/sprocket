import { describe, expect, test } from "vite-plus/test";
import { crossed, guidesOf, lineUp, resizeBox, union } from "@sprocket/ui/lib/canvas-box";
import {
  reorderedFrames,
  withFrameAfter,
  withoutFrame,
} from "../src/editor/panels/sprite/frames.ts";
import {
  colorsOf,
  compositePart,
  rotated,
  scaledPixels,
} from "../src/editor/panels/sprite/pixels.ts";
import { mirrored } from "../src/editor/panels/sprite/vectorDraft.ts";
import { shapeColors } from "../src/editor/panels/sprite/vectorStyle.ts";
import { composite, extract, type Rgba } from "../src/project/paint.ts";
import { makePixels, type Pixels } from "../src/project/sheetCutter.ts";
import type { Shape } from "../src/project/vector.ts";

const RED: Rgba = [255, 0, 0, 255];
const BLUE: Rgba = [0, 0, 255, 255];
const CLEAR: Rgba = [0, 0, 0, 0];

function pixels(rows: Rgba[][]): Pixels {
  const px = makePixels(rows[0]!.length, rows.length);
  rows.flat().forEach((color, i) => px.data.set(color, i * 4));
  return px;
}

describe("a selection's pixels", () => {
  const px = pixels([
    [RED, BLUE],
    [CLEAR, RED],
  ]);

  test("grow with every pixel kept sharp", () => {
    const big = scaledPixels(px, 4, 4);
    expect(extract(big, { x: 2, y: 0, w: 2, h: 2 }).data).toEqual(
      pixels([
        [BLUE, BLUE],
        [BLUE, BLUE],
      ]).data,
    );
    expect(scaledPixels(big, 2, 2).data).toEqual(px.data);
  });

  test("are mirrored when a side is dragged past the other", () => {
    expect(scaledPixels(px, 2, 2, { across: true }).data).toEqual(
      pixels([
        [BLUE, RED],
        [RED, CLEAR],
      ]).data,
    );
  });

  test("turn clockwise, and are back after four turns", () => {
    const turned = rotated(pixels([[RED, BLUE, CLEAR]]));
    expect([turned.width, turned.height]).toEqual([1, 3]);
    expect(turned.data).toEqual(pixels([[RED], [BLUE], [CLEAR]]).data);
    expect(rotated(rotated(rotated(rotated(px)))).data).toEqual(px.data);
  });
});

describe("drawing the picture", () => {
  test("a part of it is the same as that part of the whole", () => {
    const layers = [
      pixels([
        [RED, RED, BLUE],
        [CLEAR, BLUE, RED],
      ]),
      pixels([
        [CLEAR, [0, 255, 0, 128], CLEAR],
        [BLUE, CLEAR, [255, 255, 255, 40]],
      ]),
    ];
    const part = { x: 1, y: 0, w: 2, h: 2 };
    expect(compositePart(layers, part).data).toEqual(extract(composite(layers, 3, 2), part).data);
  });

  test("its colors come most used first, without the clear pixels", () => {
    const px = pixels([
      [BLUE, RED, RED],
      [CLEAR, CLEAR, [1, 2, 3, 4]],
    ]);
    expect(colorsOf(px, 9)).toEqual(["#ff0000", "#0000ff", "#01020304"]);
    expect(colorsOf(px, 1)).toEqual(["#ff0000"]);
  });
});

describe("boxes", () => {
  const box = { x: 10, y: 10, w: 20, h: 10 };

  test("a side dragged past the other turns the box over", () => {
    expect(resizeBox(box, "e", 5, 0, false)).toEqual({ x: 5, y: 10, w: 5, h: 10 });
    expect(crossed(box, "e", 5, 0)).toEqual({ across: true, down: false });
  });

  test("a corner can keep the box's shape, from the corner across", () => {
    expect(resizeBox(box, "nw", -10, 5, true)).toEqual({ x: -10, y: 0, w: 40, h: 20 });
  });

  test("line up with the nearest side or middle in reach", () => {
    const { xs } = guidesOf([{ x: 100, y: 0, w: 50, h: 10 }]);
    expect(xs).toEqual([100, 125, 150]);
    expect(lineUp([97, 107, 117], xs, 5)).toEqual({ by: 3, line: 100 });
    expect(lineUp([90, 110], xs, 5)).toBeUndefined();
  });

  test("a union holds them all", () => {
    expect(union([box, { x: 0, y: 15, w: 5, h: 20 }])).toEqual({ x: 0, y: 10, w: 30, h: 25 });
    expect(union([])).toBeNull();
  });
});

describe("an animation's frames", () => {
  // The frame shown second is last in the prop, as when it was added later.
  const props = { frames: ["a", "c", "b"], times: ["0", "0.4", "0.2"] };
  const places = [0, 2, 1];

  test("trade pictures and keep their times", () => {
    expect(reorderedFrames(props, places, [2, 0, 1])).toEqual(["c", "b", "a"]);
    expect(reorderedFrames(props, places, [0, 1, 2])).toEqual(props.frames);
  });

  test("a new one goes right after, and the later ones make room", () => {
    expect(withFrameAfter(props, 2, "new")).toEqual({
      frames: ["a", "c", "b", "new"],
      times: ["0", "0.6", "0.2", "0.4"],
    });
    expect(withFrameAfter(props, 0, "new")).toEqual({
      frames: ["a", "new", "c", "b"],
      times: ["0", "0.2", "0.6", "0.4"],
    });
    expect(withFrameAfter(props, 1, "new").times).toEqual(["0", "0.4", "0.6", "0.2"]);
  });

  test("a deleted one takes its time with it", () => {
    expect(withoutFrame(props, 1)).toEqual({ frames: ["a", "b"], times: ["0", "0.2"] });
  });
});

describe("shapes", () => {
  const base = { stroke: "none", strokeWidth: 0, opacity: 1 };
  const rect: Shape = {
    ...base,
    id: "r",
    kind: "rect",
    x: 10,
    y: 20,
    w: 30,
    h: 10,
    radius: 0,
    rotation: 30,
    fill: "#ff0000",
  };
  const picture = { x: 0, y: 0, w: 100, h: 100 };

  test("are mirrored in their box, and back again", () => {
    const flipped = mirrored(rect, picture, true);
    expect(flipped).toMatchObject({ x: 60, y: 20, rotation: -30 });
    expect(mirrored(flipped, picture, true)).toEqual(rect);
    const gradient = { kind: "linear" as const, angle: 90, stops: [] };
    expect(mirrored({ ...rect, gradient }, picture, false).gradient?.angle).toBe(270);
  });

  test("list their colors once each", () => {
    const outlined: Shape = { ...rect, id: "o", stroke: "#0000ff", strokeWidth: 2 };
    expect(shapeColors([rect, outlined, { ...rect, fill: "none" }], 9)).toEqual([
      "#ff0000",
      "#0000ff",
    ]);
  });
});

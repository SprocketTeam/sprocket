import { describe, expect, test } from "vite-plus/test";
import { assetRef } from "../src/project/assets.ts";
import { withCutFrames } from "../src/project/cutSheet.ts";
import { createNode, locateNode } from "../src/project/model.ts";
import { emptyProject } from "../src/project/emptyProject.ts";
import {
  cornerBackground,
  cropFrame,
  detectGrid,
  findIslands,
  gridCells,
  gridOfCount,
  isBlank,
  layoutFrames,
  makePixels,
  NO_EMPTINESS,
  type Pixels,
  type Rect,
} from "../src/project/sheetCutter.ts";

function paint(px: Pixels, r: Rect, rgba: [number, number, number, number] = [255, 0, 0, 255]) {
  for (let y = r.y; y < r.y + r.h; y++)
    for (let x = r.x; x < r.x + r.w; x++) px.data.set(rgba, (y * px.width + x) * 4);
}

function sheet(width: number, height: number, blots: Rect[]) {
  const px = makePixels(width, height);
  for (const b of blots) paint(px, b);
  return px;
}

describe("grids", () => {
  test("cells by size fit whole, row by row", () => {
    const g = { width: 16, height: 16, offsetX: 0, offsetY: 0, spacingX: 0, spacingY: 0 };
    const cells = gridCells(40, 32, g);
    expect(cells).toEqual([
      { x: 0, y: 0, w: 16, h: 16 },
      { x: 16, y: 0, w: 16, h: 16 },
      { x: 0, y: 16, w: 16, h: 16 },
      { x: 16, y: 16, w: 16, h: 16 },
    ]);
  });

  test("offset and spacing", () => {
    const g = { width: 8, height: 8, offsetX: 1, offsetY: 1, spacingX: 2, spacingY: 2 };
    expect(gridCells(28, 10, g).map((c) => c.x)).toEqual([1, 11]);
  });

  test("by count works out the size", () => {
    expect(gridOfCount(96, 32, 3, 1)).toMatchObject({ width: 32, height: 32 });
  });
});

describe("detecting a grid", () => {
  test("a row of 16 pixel cells with sprites padded inside", () => {
    const px = sheet(
      64,
      16,
      [0, 1, 2, 3].map((i) => ({ x: i * 16 + 3, y: 2, w: 10, h: 12 })),
    );
    expect(detectGrid(px, NO_EMPTINESS)).toEqual({
      width: 16,
      height: 16,
      offsetX: 0,
      offsetY: 0,
      spacingX: 0,
      spacingY: 0,
    });
  });

  test("cells of different widths still find the cell", () => {
    const widths = [4, 10, 7, 12];
    const px = sheet(
      64,
      32,
      widths.flatMap((w, i) => [
        { x: i * 16 + 2, y: 3, w, h: 10 },
        { x: i * 16 + 1, y: 18, w, h: 12 },
      ]),
    );
    expect(detectGrid(px, NO_EMPTINESS)).toMatchObject({ width: 16, height: 16 });
  });

  test("gutters between cells that touch their edges", () => {
    // Three 8 pixel cells, 1 pixel apart: 8 + 1 + 8 + 1 + 8 = 26.
    const px = sheet(
      26,
      8,
      [0, 1, 2].map((i) => ({ x: i * 9, y: 0, w: 8, h: 8 })),
    );
    expect(detectGrid(px, NO_EMPTINESS)).toMatchObject({ width: 8, spacingX: 1, height: 8 });
  });

  test("a flat background counts as empty", () => {
    const px = sheet(32, 16, []);
    paint(px, { x: 0, y: 0, w: 32, h: 16 }, [255, 0, 255, 255]);
    paint(px, { x: 4, y: 4, w: 8, h: 8 });
    paint(px, { x: 20, y: 4, w: 8, h: 8 });
    const background = cornerBackground(px);
    expect(background).toEqual([255, 0, 255]);
    expect(detectGrid(px, { alpha: 0, background })).toMatchObject({ width: 16, height: 16 });
  });

  test("a blank picture has no grid", () => {
    expect(detectGrid(makePixels(32, 32), NO_EMPTINESS)).toBeNull();
  });
});

describe("finding sprites", () => {
  test("separate drawings in reading order, specks left out", () => {
    const px = sheet(40, 30, [
      { x: 22, y: 2, w: 6, h: 6 },
      { x: 2, y: 3, w: 5, h: 5 },
      { x: 4, y: 18, w: 8, h: 8 },
      { x: 35, y: 25, w: 1, h: 1 },
    ]);
    const found = findIslands(px, { ...NO_EMPTINESS, merge: 0, minSize: 2 });
    expect(found).toEqual([
      { x: 2, y: 3, w: 5, h: 5 },
      { x: 22, y: 2, w: 6, h: 6 },
      { x: 4, y: 18, w: 8, h: 8 },
    ]);
  });

  test("close drawings join", () => {
    const px = sheet(30, 10, [
      { x: 2, y: 2, w: 4, h: 6 },
      { x: 8, y: 2, w: 2, h: 2 },
      { x: 20, y: 2, w: 4, h: 6 },
    ]);
    expect(findIslands(px, { ...NO_EMPTINESS, merge: 2, minSize: 1 })).toEqual([
      { x: 2, y: 2, w: 8, h: 6 },
      { x: 20, y: 2, w: 4, h: 6 },
    ]);
  });

  test("diagonal pixels are one drawing", () => {
    const px = sheet(4, 4, [
      { x: 0, y: 0, w: 1, h: 1 },
      { x: 1, y: 1, w: 1, h: 1 },
    ]);
    expect(findIslands(px, { ...NO_EMPTINESS, merge: 0, minSize: 1 })).toHaveLength(1);
  });
});

describe("cutting frames", () => {
  test("blank cells", () => {
    const px = sheet(32, 16, [{ x: 2, y: 2, w: 4, h: 4 }]);
    expect(isBlank(px, { x: 0, y: 0, w: 16, h: 16 }, NO_EMPTINESS)).toBe(false);
    expect(isBlank(px, { x: 16, y: 0, w: 16, h: 16 }, NO_EMPTINESS)).toBe(true);
  });

  test("same size frames keep their feet on the bottom", () => {
    const cuts = layoutFrames(
      [
        { x: 0, y: 0, w: 10, h: 20 },
        { x: 20, y: 0, w: 6, h: 10 },
      ],
      true,
      "bottom",
    );
    expect(cuts[1]).toMatchObject({ width: 10, height: 20, dx: 2, dy: 10 });
    expect(layoutFrames([{ x: 0, y: 0, w: 6, h: 10 }], false, "bottom")[0]).toMatchObject({
      width: 6,
      height: 10,
      dx: 0,
      dy: 0,
    });
  });

  test("a crop clears the background color", () => {
    const px = sheet(4, 4, []);
    paint(px, { x: 0, y: 0, w: 4, h: 4 }, [0, 255, 0, 255]);
    paint(px, { x: 1, y: 1, w: 1, h: 1 });
    const out = cropFrame(
      px,
      { from: { x: 0, y: 0, w: 2, h: 2 }, width: 2, height: 2, dx: 0, dy: 0 },
      [0, 255, 0],
    );
    expect([...out.data.subarray(0, 4)]).toEqual([0, 0, 0, 0]);
    expect([...out.data.subarray(12, 16)]).toEqual([255, 0, 0, 255]);
  });
});

describe("making frames", () => {
  const frames = [1, 2].map((n) => ({
    id: `f${n}`,
    name: `knight ${n}.png`,
    type: "image/png",
    size: 10,
  }));

  test("frames go in a folder named after the sheet, and become a Sprite's animation", () => {
    const sprite = createNode("Sprite", "Knight");
    const root = { ...createNode("Group2D", "Main"), children: [sprite] };
    const withSprite = {
      ...emptyProject(),
      scenes: [{ id: "main", name: "Main", root, settings: {} }],
    };
    const next = withCutFrames(withSprite, {
      name: "knight",
      frames,
      animation: { spriteId: sprite.id, name: "walk", fps: 12 },
      smoothing: false,
    });
    const folder = next.folders!.find((f) => f.name === "knight")!;
    expect(next.assets!.filter((a) => a.folder === folder.id)).toHaveLength(2);
    const placed = locateNode(next, sprite.id)!.node;
    expect(placed.props).toMatchObject({ animation: "walk", smoothing: false });
    expect(placed.children[0]).toMatchObject({
      type: "Animation",
      name: "walk",
      props: { frames: [assetRef("f1"), assetRef("f2")], fps: 12 },
    });
  });

  test("without a Sprite, only the frames are added", () => {
    const next = withCutFrames(emptyProject(), { name: "coins", frames, smoothing: true });
    expect(next.assets).toHaveLength(2);
    expect(next.folders!.map((f) => f.name)).toEqual(["coins"]);
  });
});

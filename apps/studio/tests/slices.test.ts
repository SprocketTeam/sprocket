import { expect, test } from "vite-plus/test";
import {
  cellKey,
  firstCell,
  gridFrom,
  inOrder,
  keepIn,
} from "../src/editor/panels/slicer/slices.ts";

const grid = { width: 32, height: 16, offsetX: 4, offsetY: 2, spacingX: 1, spacingY: 3 };

test("a grid's first cell carries its size and offset, and keeps its spacing", () => {
  expect(gridFrom(grid, firstCell(grid))).toEqual(grid);
  expect(gridFrom(grid, { x: 0, y: 0, w: 8, h: 8 })).toEqual({
    ...grid,
    width: 8,
    height: 8,
    offsetX: 0,
    offsetY: 0,
  });
});

test("a box stays in the sheet, in whole pixels", () => {
  expect(keepIn({ x: -3.4, y: 90.2, w: 20, h: 20 }, 100, 100)).toEqual({
    x: 0,
    y: 80,
    w: 20,
    h: 20,
  });
  expect(keepIn({ x: 5, y: 5, w: 0.2, h: 500 }, 100, 100)).toEqual({ x: 5, y: 0, w: 1, h: 100 });
});

test("frames keep the order they were dragged into, and new ones go last", () => {
  const cells = [0, 1, 2].map((i) => ({ x: i * 10, y: 0, w: 10, h: 10 }));
  const order = [cellKey(cells[2]!), "gone", cellKey(cells[0]!)];
  expect(inOrder(cells, order).map((c) => c.x)).toEqual([20, 0, 10]);
  expect(inOrder(cells, [])).toEqual(cells);
});

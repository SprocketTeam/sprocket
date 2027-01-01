import { expect, test } from "vite-plus/test";
import { cornersThrough } from "../src/editor/scene/node2d/treeBox.ts";

const at = (x: number, y: number, rotation = 0, scaleX = 1, scaleY = scaleX) => ({
  x,
  y,
  rotation,
  scaleX,
  scaleY,
});

const bounds = (corners: (readonly [number, number])[]) => {
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(
    (n) => Math.round(n * 100) / 100 + 0,
  );
};

test("a box moves, scales, and turns with the nodes it's in, closest first", () => {
  const box = { x: -10, y: -5, w: 20, h: 10 };
  expect(bounds(cornersThrough(box, []))).toEqual([-10, -5, 10, 5]);
  expect(bounds(cornersThrough(box, [at(100, 50, 0, 2)]))).toEqual([80, 40, 120, 60]);
  expect(bounds(cornersThrough(box, [at(100, 50, 90)]))).toEqual([95, 40, 105, 60]);
  expect(bounds(cornersThrough(box, [at(10, 0), at(0, 0, 90, 2)]))).toEqual([-10, 0, 10, 40]);
});

test("a child turned one way in a parent turned back is as tight as it looks", () => {
  const corners = cornersThrough({ x: -10, y: -10, w: 20, h: 20 }, [at(0, 0, 45), at(0, 0, -45)]);
  expect(bounds(corners)).toEqual([-10, -10, 10, 10]);
});

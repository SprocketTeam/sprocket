import { expect, test } from "vite-plus/test";
import { angleEnd } from "./paint.ts";

test("Shift holds a line to the nearest 45°", () => {
  expect(angleEnd(0, 0, 10, 2)).toEqual({ x: 10, y: 0 });
  expect(angleEnd(0, 0, -1, 9)).toEqual({ x: 0, y: 9 });
  expect(angleEnd(0, 0, 8, 7)).toEqual({ x: 8, y: 8 });
  expect(angleEnd(0, 0, -6, 7)).toEqual({ x: -7, y: 7 });
  expect(angleEnd(5, 5, -5, 6)).toEqual({ x: -5, y: 5 });
});

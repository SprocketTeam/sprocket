import { expect, test } from "vite-plus/test";
import { resizedProps } from "../src/editor/scene/screen/resizeAbsolute.ts";

const at = { left: 20, top: 10, width: 100, height: 40, layout: { width: 400, height: 300 } };
const sides = { left: "20", top: "10", right: "auto", bottom: "auto", width: "auto" };

test("the far corner only changes the size", () => {
  expect(resizedProps({ ...sides, anchor: "none" }, at, [1, 1], { x: 30, y: 5 })).toEqual({
    width: "130",
    height: "45",
  });
});

test("the near edge moves with the pointer and the far one stays", () => {
  expect(resizedProps({ ...sides, anchor: "none" }, at, [-1, 0], { x: 30, y: 99 })).toEqual({
    width: "70",
    left: "50",
    right: "auto",
  });
  expect(resizedProps({ ...sides, anchor: "top-left" }, at, [0, -1], { x: 0, y: -10 })).toEqual({
    height: "50",
    top: "0",
  });
});

test("a node placed from its right side keeps its left edge when the right one is dragged", () => {
  const p = { ...sides, left: "auto", right: "280", anchor: "none" };
  expect(resizedProps(p, at, [1, 0], { x: 10, y: 0 })).toEqual({
    width: "110",
    left: "20",
    right: "auto",
  });
  expect(resizedProps({ ...p, anchor: "right" }, at, [1, 0], { x: 10, y: 0 })).toEqual({
    width: "110",
    right: "270",
  });
});

test("a centered node shifts by half, so its other edge stays", () => {
  expect(
    resizedProps({ ...sides, left: "0", anchor: "center" }, at, [1, 0], { x: 20, y: 0 }),
  ).toEqual({
    width: "120",
    left: "10",
  });
});

test("a filling node changes its distance from that edge", () => {
  expect(
    resizedProps({ ...sides, right: "20", anchor: "fill" }, at, [1, 0], { x: -30, y: 0 }),
  ).toEqual({
    right: "50",
  });
});

test("a size stops at a few pixels, and the still edge doesn't move", () => {
  expect(resizedProps({ ...sides, anchor: "none" }, at, [-1, 0], { x: 500, y: 0 })).toEqual({
    width: "4",
    left: "116",
    right: "auto",
  });
});

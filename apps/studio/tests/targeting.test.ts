import { describe, expect, test } from "vite-plus/test";
import { gapDistance, pickGap, pickSlot, type Box, type Gap } from "../src/blocks/targeting.ts";

const box = (left: number, top: number, right: number, bottom: number): Box => ({
  left,
  top,
  right,
  bottom,
});

describe("pickSlot", () => {
  // `( a ) + ( b )`: two inputs side by side.
  const sum = [box(10, 0, 60, 30), box(90, 0, 140, 30)];

  test("picks the input under the pointer, not the first one", () => {
    expect(pickSlot(sum, { x: 100, y: 15 })).toBe(1);
    expect(pickSlot(sum, { x: 20, y: 15 })).toBe(0);
  });

  test("picks nothing between or outside inputs", () => {
    expect(pickSlot(sum, { x: 75, y: 15 })).toBe(-1);
    expect(pickSlot(sum, { x: 100, y: 40 })).toBe(-1);
  });

  test("picks the innermost of nested inputs", () => {
    // `join (item (1) of (list)) ( )`: the item block fills join's first input.
    const nested = [box(10, 0, 200, 40), box(60, 5, 90, 35), box(220, 0, 260, 40)];
    expect(pickSlot(nested, { x: 70, y: 20 })).toBe(1);
    expect(pickSlot(nested, { x: 30, y: 20 })).toBe(0);
  });
});

describe("pickGap", () => {
  const gap = (left: number, right: number, y: number, rank = 0): Gap => ({ left, right, y, rank });

  test("measures only vertically while the pointer is over the line", () => {
    expect(gapDistance(gap(0, 100, 50), { x: 40, y: 60 })).toBe(10);
    expect(gapDistance(gap(0, 100, 50), { x: 103, y: 54 })).toBe(5);
  });

  test("picks the gap nearest the pointer in a stack", () => {
    // Three 48-tall blocks: gaps under each.
    const stack = [gap(0, 200, 48), gap(0, 200, 96), gap(0, 200, 144)];
    expect(pickGap(stack, { x: 150, y: 100 }, 48)).toBe(1);
    expect(pickGap(stack, { x: 150, y: 130 }, 48)).toBe(2);
  });

  test("goes inside a C-block when the pointer is in its mouth", () => {
    // A C-block's mouth at y 48 (indented) and its bottom at y 120.
    const c = [gap(16, 200, 48), gap(0, 200, 120)];
    expect(pickGap(c, { x: 60, y: 60 }, 48)).toBe(0);
    expect(pickGap(c, { x: 60, y: 110 }, 48)).toBe(1);
  });

  test("ignores gaps out of reach", () => {
    expect(pickGap([gap(0, 100, 50)], { x: 50, y: 120 }, 48)).toBe(-1);
    expect(pickGap([gap(0, 100, 50)], { x: 200, y: 50 }, 48)).toBe(-1);
  });

  test("breaks a tie by rank", () => {
    expect(pickGap([gap(0, 100, 50, 2), gap(0, 100, 50, 0)], { x: 50, y: 50 }, 48)).toBe(1);
  });
});

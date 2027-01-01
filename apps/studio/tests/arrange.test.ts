import { describe, expect, test } from "vite-plus/test";
import { packColumns, tidyColumns, type Box, type Placed } from "../src/blocks/arrange.ts";

const spacing = { column: 10, row: 10 };
const box = (width: number, height: number, section = 0): Box => ({ width, height, section });

function bounds(boxes: Box[], at: { x: number; y: number }[]) {
  return {
    width: Math.max(...at.map((p, i) => p.x + boxes[i]!.width)),
    height: Math.max(...at.map((p, i) => p.y + boxes[i]!.height)),
  };
}

describe("clean up", () => {
  test("spreads many scripts into columns instead of one long line", () => {
    const boxes = Array.from({ length: 12 }, () => box(100, 100));
    const at = packColumns(boxes, 16 / 10, spacing);
    const { width, height } = bounds(boxes, at);
    expect(new Set(at.map((p) => p.x)).size).toBeGreaterThan(2);
    expect(width / height).toBeGreaterThan(0.8);
    expect(width / height).toBeLessThan(3);
  });

  test("keeps a wide block from pushing narrow ones far to the side", () => {
    const boxes = [box(50, 40), box(50, 40), box(600, 40), box(50, 40), box(50, 40), box(50, 40)];
    const at = packColumns(boxes, 1, spacing);
    const wide = at[2]!;
    const sharing = at.filter((p) => p.x === wide.x).length;
    expect(sharing).toBeGreaterThan(1);
    expect(bounds(boxes, at).width).toBeLessThan(800);
  });

  test("never puts two sections in one column", () => {
    const boxes = [box(80, 30, 0), box(80, 30, 1), box(80, 30, 1), box(40, 20, 2)];
    const at = packColumns(boxes, 0.2, spacing);
    expect(at[0]!.x).not.toBe(at[1]!.x);
    expect(at[1]!.x).toBe(at[2]!.x);
    expect(at[3]!.x).toBeGreaterThan(at[2]!.x);
  });

  test("never overlaps", () => {
    const boxes = [box(120, 300), box(40, 20), box(200, 60), box(90, 90, 1), box(30, 400, 1)];
    const at = packColumns(boxes, 1.6, spacing);
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b, p, q] = [boxes[i]!, boxes[j]!, at[i]!, at[j]!];
        const apart =
          p.x + a.width <= q.x ||
          q.x + b.width <= p.x ||
          p.y + a.height <= q.y ||
          q.y + b.height <= p.y;
        expect(apart).toBe(true);
      }
  });

  test("plain clean up keeps the user's columns", () => {
    const placed = [
      { left: 420, top: 12, width: 100, height: 80 },
      { left: 0, top: 300, width: 150, height: 60 },
      { left: 10, top: 0, width: 160, height: 200 },
      { left: 400, top: 500, width: 120, height: 40 },
      { left: 900, top: 40, width: 50, height: 50 },
    ];
    const at = tidyColumns(placed, spacing);
    expect(at[2]).toEqual({ x: 0, y: 0 });
    expect(at[1]).toEqual({ x: 0, y: 210 });
    expect(at[0]).toEqual({ x: 170, y: 0 });
    expect(at[3]).toEqual({ x: 170, y: 90 });
    expect(at[4]).toEqual({ x: 300, y: 0 });
  });

  test("a tall define doesn't push down the scripts in the next column", () => {
    const placed = [
      { left: 0, top: 0, width: 200, height: 400 },
      { left: 260, top: 0, width: 100, height: 40 },
      { left: 255, top: 90, width: 100, height: 40 },
    ];
    const at = tidyColumns(placed, spacing);
    expect(at[1]).toEqual({ x: 210, y: 0 });
    expect(at[2]).toEqual({ x: 210, y: 50 });
  });

  test("plain clean up twice changes nothing", () => {
    const placed: Placed[] = [
      { left: 30, top: 200, width: 220, height: 90 },
      { left: 0, top: 0, width: 80, height: 300 },
      { left: 140, top: 20, width: 60, height: 40 },
      { left: 600, top: 10, width: 300, height: 120 },
      { left: 610, top: 400, width: 40, height: 40 },
    ];
    const once = tidyColumns(placed, spacing);
    const moved = placed.map((b, i) => ({ ...b, left: once[i]!.x, top: once[i]!.y }));
    expect(tidyColumns(moved, spacing)).toEqual(once);
  });

  test("plain clean up never overlaps", () => {
    const placed: Placed[] = [
      { left: 0, top: 0, width: 400, height: 300 },
      { left: 100, top: 50, width: 60, height: 60 },
      { left: 150, top: 500, width: 500, height: 40 },
      { left: 300, top: 20, width: 80, height: 400 },
      { left: 900, top: 0, width: 30, height: 30 },
    ];
    const at = tidyColumns(placed, spacing);
    for (let i = 0; i < placed.length; i++)
      for (let j = i + 1; j < placed.length; j++) {
        const [a, b, p, q] = [placed[i]!, placed[j]!, at[i]!, at[j]!];
        const apart =
          p.x + a.width <= q.x ||
          q.x + b.width <= p.x ||
          p.y + a.height <= q.y ||
          q.y + b.height <= p.y;
        expect(apart).toBe(true);
      }
  });
});

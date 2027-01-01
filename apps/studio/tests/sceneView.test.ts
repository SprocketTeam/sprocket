import { describe, expect, test } from "vite-plus/test";
import { createCanvasView } from "@sprocket/ui/lib/canvas-view";
import {
  centerOn,
  fitRect,
  gizmoScale,
  gridStep,
  openingView,
  screenFrame,
  toWorld,
  unionRects,
  VIEW_STEPS,
} from "../src/editor/scene/viewMath.ts";

const panel = { w: 800, h: 600 };
const round = (n: number) => Math.round(n * 1000) / 1000;
const middleOf = (v: { x: number; y: number; zoom: number }) => {
  const p = toWorld(v, { x: panel.w / 2, y: panel.h / 2 });
  return { x: round(p.x), y: round(p.y) };
};

describe("Scene view", () => {
  test("zoom stays in range and steps through the presets", () => {
    const [min, max] = [VIEW_STEPS[0]!, VIEW_STEPS.at(-1)!];
    const view = createCanvasView(null, { min, max, steps: VIEW_STEPS });
    const zoomOf = (change: () => void) => (change(), view.get().zoom);
    expect(zoomOf(() => view.zoomTo(1000))).toBe(max);
    expect(zoomOf(() => view.zoomTo(0))).toBe(min);
    view.zoomTo(1);
    expect(zoomOf(() => view.step(1))).toBe(1.5);
    expect(zoomOf(() => view.step(-1))).toBe(1);
    view.zoomTo(1.2);
    expect(zoomOf(() => view.step(-1))).toBe(1);
  });

  test("centering puts the point in the middle of the panel", () => {
    const view = centerOn({ x: 40, y: -20 }, panel, 2);
    expect(middleOf(view)).toEqual({ x: 40, y: -20 });
  });

  test("fitting centers a rect and zooms in no further than the cap", () => {
    const small = fitRect({ x: 10, y: 10, w: 20, h: 20 }, panel, 1);
    expect(small.zoom).toBe(1);
    expect(middleOf(small)).toEqual({ x: 20, y: 20 });
    const big = fitRect({ x: -1000, y: 0, w: 4000, h: 300 }, panel, 1);
    expect(big.zoom).toBeLessThan(1);
    expect(4000 * big.zoom).toBeLessThanOrEqual(panel.w);
    expect(middleOf(big).x).toBeCloseTo(1000);
  });

  test("a line of nodes fits along its length", () => {
    const view = fitRect({ x: 0, y: 0, w: 2000, h: 0 }, panel, 1);
    expect(view.zoom).toBeCloseTo((800 - 96) / 2000);
  });

  test("bounds join what's drawn and skip empty boxes", () => {
    expect(unionRects([])).toBeNull();
    expect(
      unionRects([
        { x: 0, y: 0, w: 0, h: 0 },
        { x: 10, y: 20, w: 5, h: 5 },
        { x: -5, y: 30, w: 10, h: 10 },
      ]),
    ).toEqual({ x: -5, y: 20, w: 20, h: 20 });
  });

  test("the screen frame sits at the origin, or around the camera at its zoom", () => {
    const screen = { w: 480, h: 360 };
    expect(screenFrame(screen)).toEqual({ x: 0, y: 0, w: 480, h: 360 });
    expect(screenFrame(screen, { x: 1000, y: 200, zoom: 2 })).toEqual({
      x: 880,
      y: 110,
      w: 240,
      h: 180,
    });
  });

  test("a prefab opens centered on its nodes, not the screen's corner", () => {
    const frame = { x: 0, y: 0, w: 480, h: 360 };
    const content = { x: -16, y: -16, w: 32, h: 32 };
    const view = openingView({ prefab: true, content, frame, panel });
    expect(middleOf(view)).toEqual({ x: 0, y: 0 });
    expect(view.zoom).toBe(1);
  });

  test("a scene smaller than the screen fits its nodes; a level centers on the screen", () => {
    const frame = { x: 0, y: 0, w: 480, h: 360 };
    const small = openingView({
      prefab: false,
      content: { x: 100, y: 100, w: 50, h: 40 },
      frame,
      panel,
    });
    expect(middleOf(small)).toEqual({ x: 125, y: 120 });
    const level = openingView({
      prefab: false,
      content: { x: 0, y: 0, w: 3000, h: 400 },
      frame,
      panel,
    });
    expect(middleOf(level)).toEqual({ x: 240, y: 180 });
    const empty = openingView({ prefab: false, content: null, frame, panel });
    expect(middleOf(empty)).toEqual({ x: 240, y: 180 });
  });

  test("grid dots stay a readable distance apart at any zoom", () => {
    for (const zoom of [0.05, 0.1, 0.3, 1, 2.5, 8, 16]) {
      const px = gridStep(zoom) * zoom;
      expect(px).toBeGreaterThanOrEqual(16);
      expect(px).toBeLessThan(64);
    }
  });

  test("gizmo handles keep their size on screen at any zoom and parent scale", () => {
    for (const [zoom, parents] of [
      [1, 1],
      [0.1, 1],
      [8, 1],
      [2, 0.5],
      [0.25, 3],
    ] as const)
      expect(8 * gizmoScale(zoom, parents) * zoom * parents).toBeCloseTo(8);
    expect(Number.isFinite(gizmoScale(0, 1))).toBe(true);
  });
});

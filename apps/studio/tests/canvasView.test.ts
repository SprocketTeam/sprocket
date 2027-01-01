// @vitest-environment jsdom
import { expect, test } from "vite-plus/test";
import { createCanvasView } from "@sprocket/ui/lib/canvas-view";

let resized = () => {};
globalThis.ResizeObserver = class {
  constructor(run: () => void) {
    resized = run;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

test("a view keeps the point under the pointer while it zooms", () => {
  const frame = document.createElement("div");
  Object.defineProperties(frame, { clientWidth: { value: 400 }, clientHeight: { value: 300 } });
  frame.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300 }) as DOMRect;
  const view = createCanvasView({ width: 32, height: 32 });
  const detach = view.attach(frame);
  // Whole steps only, so every pixel is the same size: 252 / 32 is 7.875.
  expect(view.get()).toEqual({ x: 88, y: 38, zoom: 7 });
  const before = view.toCanvas(150, 100);
  view.zoomBy(2, { x: 150, y: 100 });
  const after = view.toCanvas(150, 100);
  expect(after.x).toBeCloseTo(before.x, 1);
  expect(after.y).toBeCloseTo(before.y, 1);
  view.panBy(10_000, 0);
  expect(view.get().x).toBeLessThan(400);
  detach();
});

test("resizing the frame keeps the middle still, and a hidden one moves nothing", () => {
  const frame = document.createElement("div");
  const size = { w: 800, h: 600 };
  Object.defineProperties(frame, {
    clientWidth: { get: () => size.w },
    clientHeight: { get: () => size.h },
  });
  const view = createCanvasView(null);
  const detach = view.attach(frame);
  view.setViewport({ x: 120, y: 80, zoom: 1.5 });
  const middle = () => {
    const { x, y, zoom } = view.get();
    return { x: (size.w / 2 - x) / zoom, y: (size.h / 2 - y) / zoom };
  };
  const before = middle();
  Object.assign(size, { w: 0, h: 0 });
  resized();
  expect(view.get()).toEqual({ x: 120, y: 80, zoom: 1.5 });
  Object.assign(size, { w: 1000, h: 500 });
  resized();
  expect(middle().x).toBeCloseTo(before.x);
  expect(middle().y).toBeCloseTo(before.y);
  detach();
});

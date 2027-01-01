// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { createConnector } from "@sprocket/ui/lib/canvas-connect";
import { createDrags } from "@sprocket/ui/hooks/use-canvas-drags";
import { resizeKey } from "@sprocket/ui/lib/canvas-resize";
import { stepMove } from "@sprocket/ui/lib/canvas-move";
import type { Box, Handle } from "@sprocket/ui/lib/canvas-box";

let el: HTMLElement;
beforeEach(() => {
  el = document.createElement("div");
  document.body.append(el);
  vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => (run(0), 0));
});
afterEach(() => {
  el.remove();
  vi.unstubAllGlobals();
});

type Keys = { shiftKey?: boolean; altKey?: boolean };
const pointer = (type: string, x: number, y: number, keys: Keys = {}) =>
  new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: "mouse",
    isPrimary: true,
    button: type === "pointermove" ? -1 : 0,
    buttons: type === "pointerup" ? 0 : 1,
    clientX: x,
    clientY: y,
    ...keys,
  });
/** Presses, and returns what React would hand to a handler. */
const press = (x: number, y: number, keys?: Keys, on = el) => {
  const nativeEvent = pointer("pointerdown", x, y, keys);
  on.dispatchEvent(nativeEvent);
  return { nativeEvent, currentTarget: on };
};
const drag = (x: number, y: number, keys?: Keys) =>
  document.dispatchEvent(pointer("pointermove", x, y, keys));
const lift = (x: number, y: number, keys?: Keys) =>
  document.dispatchEvent(pointer("pointerup", x, y, keys));
const key = (name: string, init: KeyboardEventInit = {}) =>
  document.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, ...init }));

test("a move steps with the pointer, and drops once", () => {
  const drags = createDrags();
  const log: unknown[] = [];
  const e = press(10, 10);
  drags.move(e, {
    toCanvas: (x, y) => ({ x: x / 2, y: y / 2 }),
    onStep: ({ dx, dy }) => log.push(["step", dx, dy]),
    onMove: ({ dx, dy }) => log.push(["move", dx, dy]),
    onEnd: (end) => log.push(end),
  });
  expect(drags.isDragging()).toBe(true);
  drag(11, 10);
  drag(15, 30);
  lift(15, 30);
  expect(log).toEqual([["step", 2.5, 10], { canceled: false, moved: true }, ["move", 2.5, 10]]);
  expect(drags.isDragging()).toBe(false);
});

test("Shift pressed mid-drag keeps the axis without moving the pointer, and Escape cancels", () => {
  const drags = createDrags();
  const steps: number[][] = [];
  const moved = vi.fn();
  const ended = vi.fn();
  drags.move(press(0, 0), {
    onStep: ({ dx, dy }) => steps.push([dx, dy]),
    onMove: moved,
    onEnd: ended,
  });
  drag(20, 5);
  key("Shift", { shiftKey: true });
  expect(steps).toEqual([
    [20, 5],
    [20, 0],
  ]);
  key("Escape");
  lift(20, 5);
  expect(moved).not.toHaveBeenCalled();
  expect(ended).toHaveBeenCalledExactlyOnceWith({ canceled: true, moved: true });
});

test("a press that doesn't travel is a click, and closing cancels", () => {
  const drags = createDrags();
  const ended = vi.fn();
  const options = { onStep: () => {}, onMove: () => {}, onEnd: ended };
  drags.move(press(0, 0), options);
  lift(1, 1);
  expect(ended).toHaveBeenLastCalledWith({ canceled: false, moved: false });
  drags.move(press(0, 0), options);
  drag(30, 0);
  drags.cancel();
  expect(ended).toHaveBeenLastCalledWith({ canceled: true, moved: true });
  expect(drags.isDragging()).toBe(false);
});

const resized = (
  box: Box,
  handle: Handle,
  by: [number, number],
  more: object = {},
  keys: Keys = {},
) => {
  const drags = createDrags();
  let out: { box: Box; mirror: { across: boolean; down: boolean } } | undefined;
  drags.resize(press(100, 100), handle, {
    box,
    onStep: () => {},
    onResize: (next) => (out = next),
    ...more,
  });
  drag(100 + by[0], 100 + by[1], keys);
  lift(100 + by[0], 100 + by[1], keys);
  return out;
};
const BOX = { x: 10, y: 10, w: 20, h: 10 };

test("a resize keeps fractions, mirrors past the far side, and keeps its shape with Shift", () => {
  expect(resized(BOX, "se", [5.5, 3])?.box).toEqual({ x: 10, y: 10, w: 25.5, h: 13 });
  expect(resized(BOX, "e", [-30, 0])).toMatchObject({
    box: { x: 0, y: 10, w: 10, h: 10 },
    mirror: { across: true, down: false },
  });
  expect(resized(BOX, "se", [20, 0], {}, { shiftKey: true })?.box).toEqual({
    x: 10,
    y: 10,
    w: 40,
    h: 20,
  });
  expect(resized(BOX, "e", [-30, 0], { keepSides: true })?.box.w).toBe(1);
  expect(resized(BOX, "se", [900, 900], { bounds: { width: 64, height: 32 } })?.box).toEqual({
    x: 10,
    y: 10,
    w: 54,
    h: 22,
  });
});

test("a turned box grows along its own side, and its far side stays where it's drawn", () => {
  const box = resized({ x: 0, y: 0, w: 20, h: 10 }, "e", [0, 10], { turn: 90 })!.box;
  expect(box.w).toBeCloseTo(30);
  expect(box.h).toBeCloseTo(10);
  // The left side's middle is drawn above the center of a box turned a quarter.
  expect(box.x + box.w / 2).toBeCloseTo(10);
  expect(box.y + box.h / 2 - box.w / 2).toBeCloseTo(5 - 10);
});

test("a box can grow about its middle", () => {
  expect(resized(BOX, "e", [5, 0], { pivot: () => ({ x: 0.5, y: 0.5 }) })?.box).toEqual({
    x: 5,
    y: 10,
    w: 30,
    h: 10,
  });
});

test("a drawn box goes any way from the press, square with Shift", () => {
  const drags = createDrags();
  let out: Box | undefined;
  const options = { onStep: () => {}, onResize: ({ box }: { box: Box }) => (out = box) };
  drags.draw(press(50, 50), { x: 50, y: 50 }, options);
  drag(30, 60);
  lift(30, 60);
  expect(out).toEqual({ x: 30, y: 50, w: 20, h: 10 });
  drags.draw(press(50, 50), { x: 50, y: 50 }, options);
  drag(30, 60, { shiftKey: true });
  lift(30, 60, { shiftKey: true });
  expect(out).toEqual({ x: 30, y: 50, w: 20, h: 20 });
});

test("arrow keys on a handle resize by the step, and ten with Shift", () => {
  const boxes: Box[] = [];
  const on = (name: string, shiftKey = false, handle: Handle = "e") =>
    resizeKey(new KeyboardEvent("keydown", { key: name, shiftKey }), handle, {
      box: BOX,
      onResize: ({ box }) => boxes.push(box),
    });
  expect(on("ArrowRight")).toBe(true);
  expect(on("ArrowRight", true)).toBe(true);
  expect(on("ArrowLeft", false, "nw")).toBe(true);
  expect(on("ArrowUp")).toBe(false);
  expect(boxes).toEqual([
    { x: 10, y: 10, w: 21, h: 10 },
    { x: 10, y: 10, w: 30, h: 10 },
    { x: 9, y: 10, w: 21, h: 10 },
  ]);
  const moved = vi.fn();
  stepMove(0.25, 0, { onMove: moved });
  expect(moved.mock.calls[0]![0]).toEqual({ dx: 0.25, dy: 0 });
});

test("spans move together, land on a target, stop at their limits, and stretch from an end", () => {
  const drags = createDrags();
  el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 20 }) as DOMRect;
  const steps: object[] = [];
  const dropped = vi.fn();
  const item = document.createElement("button");
  const end = document.createElement("span");
  end.dataset.spanEdge = "end";
  item.append(end);
  el.append(item);
  const options = {
    span: { id: "a", start: 2, end: 2 },
    track: el,
    range: () => ({ min: 0, max: 10 }),
    land: (value: number) => (Math.abs(value - 5) < 0.3 ? { value: 5, hit: 5 } : { value }),
    limits: { min: 0 },
    onStep: (step: object) => steps.push(step),
    onDrop: dropped,
  };
  drags.span(press(20, 5, {}, item), item, options);
  drag(48, 5);
  drag(-50, 5);
  drag(48, 5);
  lift(48, 5);
  expect(steps).toEqual([
    { start: 5, end: 5, by: 3, hit: 5 },
    { start: 0, end: 0, by: -2 },
    { start: 5, end: 5, by: 3, hit: 5 },
  ]);
  expect(dropped).toHaveBeenCalledExactlyOnceWith({ start: 5, end: 5, by: 3, hit: 5 });
  drags.span(press(40, 5, {}, end), end, {
    ...options,
    span: { id: "a", start: 2, end: 4 },
    limits: { min: 0, max: 6, size: 1 },
  });
  drag(90, 5);
  expect(steps.at(-1)).toMatchObject({ start: 2, end: 6 });
  drag(10, 5);
  expect(steps.at(-1)).toMatchObject({ start: 2, end: 3 });
  drags.cancel();
  expect(dropped).toHaveBeenCalledTimes(1);
});

test("a lasso touches things on the canvas, and adds with Shift", async () => {
  const drags = createDrags();
  const picked = vi.fn();
  const ended = vi.fn();
  const options = {
    toCanvas: (x: number, y: number) => ({ x: x / 10, y: y / 10 }),
    items: () => [
      { key: "a", box: { x: 1, y: 1, w: 1, h: 1 } },
      { key: "b", box: { x: 8, y: 8, w: 1, h: 1 } },
    ],
    selected: ["b"],
    onStep: () => {},
    onSelect: picked,
    onEnd: ended,
  };
  drags.lasso(press(0, 0), options);
  drag(30, 30);
  lift(30, 30);
  expect(picked).toHaveBeenLastCalledWith(["a"]);
  drags.lasso(press(0, 0, { shiftKey: true }), options);
  drag(30, 30);
  lift(30, 30);
  expect(picked).toHaveBeenLastCalledWith(["b", "a"]);
  drags.lasso(press(0, 0), options);
  drag(30, 30);
  key("Escape");
  await Promise.resolve();
  expect(picked).toHaveBeenCalledTimes(2);
  expect(ended).toHaveBeenLastCalledWith({ canceled: true, moved: true });
});

test("a line joins two ports from the keyboard, and only ones that fit", () => {
  const ports = ["a:out", "b:in", "c:out"].map((name, i) => {
    const port = document.createElement("i");
    port.getBoundingClientRect = () =>
      ({ left: i * 50, right: i * 50 + 10, top: 0, bottom: 10, width: 10, height: 10 }) as DOMRect;
    el.append(port);
    return { key: name, el: port as HTMLElement };
  });
  const joined = vi.fn(() => true);
  const connector = createConnector(() => ({
    ports: () => ports,
    canConnect: (from, to) => from.endsWith("out") && to.endsWith("in"),
    label: (name) => name,
    onConnect: joined,
  }));
  expect(connector.start("a:out")).toBe(true);
  expect(connector.role("b:in")).toBe("candidate");
  expect(connector.role("c:out")).toBe(undefined);
  connector.keydown(new KeyboardEvent("keydown", { key: "ArrowRight" }));
  expect(connector.get()?.to).toBe("b:in");
  connector.keydown(new KeyboardEvent("keydown", { key: "Enter" }));
  expect(joined).toHaveBeenCalledExactlyOnceWith("a:out", "b:in");
  expect(connector.active()).toBe(false);
  ports.forEach((port) => port.el.remove());
});

// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import {
  boxBeside,
  controlShown,
  focusLost,
  forgetFocus,
  rememberElement,
  type Box,
} from "../src/editor/scene/screen/focusTrail.ts";
import { appSurface } from "../src/editor/shell/surfaces.ts";

const box = (left: number, top: number, width = 10, height = 10): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

test("an arrow goes to the nearest one that way, and round from the last", () => {
  const column = [box(0, 0), box(0, 20), box(0, 40)];
  expect(boxBeside(column[0]!, column, "ArrowDown")).toBe(1);
  expect(boxBeside(column[2]!, column, "ArrowDown")).toBe(0);
  expect(boxBeside(column[0]!, column, "ArrowUp")).toBe(2);
  expect(boxBeside(column[0]!, column, "ArrowRight")).toBe(-1);
  // Two rows of two, listed one column after the other.
  const grid = [box(0, 0), box(0, 20), box(20, 0), box(20, 20)];
  expect(boxBeside(grid[0]!, grid, "ArrowRight")).toBe(2);
  expect(boxBeside(grid[0]!, grid, "ArrowDown")).toBe(1);
  expect(boxBeside(grid[3]!, grid, "ArrowLeft")).toBe(1);
  // A wide button under two small ones is still below both.
  const wide = [box(0, 0), box(40, 0), box(0, 20, 50)];
  expect(boxBeside(wide[1]!, wide, "ArrowDown")).toBe(2);
});

let surface: HTMLElement;
let leave: (() => void) | undefined;
const hides = new Map<string, () => void>();

function show(key: string) {
  const el = document.createElement("button");
  el.dataset.focusable = "";
  el.getClientRects = () => [new DOMRect(0, 0, 1, 1)] as unknown as DOMRectList;
  surface.append(el);
  const control = { key, el, pointed: false };
  const gone = controlShown(control);
  hides.set(key, () => {
    const had = document.activeElement === el;
    gone();
    el.remove();
    if (had) focusLost(control);
  });
  return el;
}

beforeEach(() => {
  vi.useFakeTimers();
  globalThis.DOMRect ??= class {} as typeof DOMRect;
  surface = document.createElement("div");
  document.body.append(surface);
  leave = appSurface(surface);
  forgetFocus();
});
afterEach(() => {
  for (const hide of hides.values()) hide();
  hides.clear();
  vi.runAllTimers();
  leave?.();
  surface.remove();
  vi.useRealTimers();
});

const focusByScript = (el: HTMLElement) => {
  rememberElement(document.activeElement!);
  el.focus();
};

test("closing a popup over a menu goes back to the button that opened it", () => {
  show("play");
  const help = show("help");
  help.focus();
  focusByScript(show("back"));
  hides.get("back")!();
  vi.runAllTimers();
  expect(document.activeElement).toBe(help);
});

test("it also does when the menu hid while the popup was open", () => {
  show("play").focus();
  show("help").focus();
  hides.get("play")!();
  hides.get("help")!();
  show("back").focus();
  vi.runAllTimers();
  hides.get("back")!();
  show("play");
  const help = show("help");
  vi.runAllTimers();
  expect(document.activeElement).toBe(help);
});

test("a menu that shows long after doesn't take the focus", () => {
  show("play").focus();
  hides.get("play")!();
  vi.runAllTimers();
  vi.advanceTimersByTime(5000);
  show("play");
  vi.runAllTimers();
  expect(document.activeElement).toBe(document.body);
});

test("a control that a script focused, or the studio, keeps the focus", () => {
  const help = show("help");
  help.focus();
  focusByScript(show("back"));
  const other = show("other");
  hides.get("back")!();
  other.focus();
  vi.runAllTimers();
  expect(document.activeElement).toBe(other);

  const field = document.createElement("input");
  document.body.append(field);
  hides.get("other")!();
  field.focus();
  vi.runAllTimers();
  expect(document.activeElement).toBe(field);
  field.remove();
});

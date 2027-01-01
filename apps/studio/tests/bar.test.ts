import { beforeEach, expect, test } from "vite-plus/test";
import { createBar, type BarHandle } from "../src/editor/shell/bar.ts";

beforeEach(() => localStorage.clear());

const saved = (key: string) => JSON.parse(localStorage.getItem(key)!) as { open: boolean };

function openBar() {
  const bar = createBar("test", { view: "a", open: true, width: 200 });
  let size = 200;
  const panel: BarHandle = {
    collapse: () => bar.resized((size = 0)),
    expand: () => bar.resized((size = 200)),
    resize: () => {},
    getSize: () => ({ inPixels: size }),
  };
  bar.start("one", true);
  bar.attach(panel);
  return bar;
}

test("a held bar closes, and opens again when released", () => {
  const bar = openBar();
  bar.hold();
  expect(bar.get().open).toBe(false);
  expect(bar.saved().open).toBe(true);
  bar.release();
  expect(bar.get().open).toBe(true);
});

test("holding doesn't change what's saved, even when the bar is opened meanwhile", () => {
  const bar = openBar();
  bar.close();
  bar.hold();
  bar.show("a");
  expect(bar.get().open).toBe(true);
  expect(saved("one").open).toBe(false);
  bar.release();
  expect(bar.get().open).toBe(false);
});

test("another project's bar starts closed while held, and keeps its own saved state", () => {
  localStorage.setItem("two", JSON.stringify({ open: true }));
  const bar = openBar();
  bar.close();
  bar.hold();
  expect(bar.start("two", false).open).toBe(false);
  bar.release();
  expect(bar.get().open).toBe(true);
  expect(saved("two").open).toBe(true);
  expect(saved("one").open).toBe(false);
});

test("a layout applied while held shows once released", () => {
  const bar = openBar();
  bar.hold();
  bar.reset(false);
  bar.release();
  expect(bar.get().open).toBe(false);
});

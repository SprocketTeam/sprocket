import { beforeEach, expect, test } from "vite-plus/test";
import { createBar } from "../src/editor/shell/bar.ts";

beforeEach(() => localStorage.clear());

test("a bar gets its first size back, also one that's closed", () => {
  const bar = createBar("test", { view: "a", open: true, width: 200 });
  let size = 200;
  let shown = true;
  bar.start("one", true);
  bar.attach({
    collapse: () => bar.resized(Number((shown = false))),
    expand: () => bar.resized(Number((shown = true))),
    resize: (next) => void (size = Number.parseFloat(next)),
    getSize: () => ({ inPixels: shown ? size : 0 }),
  });
  size = 350;
  bar.dragged();
  expect(bar.get().width).toBe(350);
  bar.resetSize();
  expect([bar.get().width, size]).toEqual([200, 200]);

  size = 350;
  bar.dragged();
  bar.close();
  bar.resetSize();
  expect([bar.get().open, size]).toEqual([false, 350]);
  bar.show();
  expect(size).toBe(200);
});

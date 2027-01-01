import { expect, test } from "vite-plus/test";
import { dragAxis } from "./dragAxis.ts";

test("a drag takes the axis it goes further along", () => {
  expect(dragAxis(5, 1, null)).toBe("x");
  expect(dragAxis(-1, -5, null)).toBe("y");
});

test("it changes axis once the other is clearly further, both ways", () => {
  expect(dragAxis(10, 12, "x")).toBe("x");
  expect(dragAxis(10, 16, "x")).toBe("y");
  expect(dragAxis(18, 16, "y")).toBe("y");
  expect(dragAxis(-22, 16, "y")).toBe("x");
});

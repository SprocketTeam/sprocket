import { expect, test } from "vite-plus/test";
import { plural, pluralOf } from "../src/index.ts";

test("pluralOf follows English spelling", () => {
  expect(pluralOf("block")).toBe("blocks");
  expect(pluralOf("entry")).toBe("entries");
  expect(pluralOf("day")).toBe("days");
  expect(pluralOf("match")).toBe("matches");
  expect(pluralOf("box")).toBe("boxes");
});

test("plural pairs a count with its word", () => {
  expect(plural(1, "problem")).toBe("1 problem");
  expect(plural(0, "problem")).toBe("0 problems");
  expect(plural(3, "child", "children")).toBe("3 children");
});

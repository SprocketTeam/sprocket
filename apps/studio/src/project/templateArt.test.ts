import { expect, test } from "vite-plus/test";
import { enlarged } from "./templateArt.ts";

test("small template pictures are drawn larger", () => {
  expect(enlarged('<svg xmlns="x" viewBox="0 0 32 16"><rect width="1"/></svg>')).toBe(
    '<svg xmlns="x" viewBox="0 0 128 64"><g transform="scale(4)"><rect width="1"/></g></svg>',
  );
  const big = '<svg viewBox="0 0 480 360"><rect/></svg>';
  expect(enlarged(big)).toBe(big);
});

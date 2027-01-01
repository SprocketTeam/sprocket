import { expect, test } from "vite-plus/test";
import { outlineShadows, text2DStyle } from "../src/editor/scene/node2d/textStyle.ts";

test("an outline is rings of the text, out to its width", () => {
  const spots = outlineShadows(6, "#000").split(", ");
  const far = spots.map((s) => {
    const [x, y] = s.split(" ").map(Number.parseFloat);
    return Math.hypot(x!, y!);
  });
  expect(Math.max(...far)).toBeCloseTo(6, 1);
  expect(far.some((d) => d < 3)).toBe(true);
  expect(spots.length).toBeLessThan(80);
});

test("the outline and shadow are on the copy behind the letters", () => {
  const p = { size: 20, color: "#fff", outlineWidth: 2, outlineColor: "#123", shadowX: 3 };
  const [behind, letters] = [text2DStyle(p, "outline"), text2DStyle(p, "letters")];
  expect(behind).toMatchObject({ color: "#123", filter: expect.stringContaining("drop-shadow") });
  expect(behind.textShadow).toBeTruthy();
  expect(letters.color).toBe("#fff");
  expect(letters.textShadow ?? letters.filter).toBeUndefined();
});

test("text with no outline has no shadows", () => {
  expect(text2DStyle({ size: 20, color: "#fff" }).textShadow).toBeUndefined();
  expect(text2DStyle({ size: 20, color: "#fff", outlineWidth: 2 }).textShadow).toContain("#000000");
});

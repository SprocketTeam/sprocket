import { describe, expect, test } from "vite-plus/test";
import { namedColors, parseCssColor } from "@sprocket/ui/lib/css-color";

const rgb = (r: number, g: number, b: number, a = 1) => ({ r, g, b, a });

describe("parseCssColor", () => {
  test("knows all 148 named colors, in any case", () => {
    expect(namedColors.size).toBe(148);
    expect(parseCssColor("green")).toEqual(rgb(0, 128, 0));
    expect(parseCssColor(" RebeccaPurple ")).toEqual(rgb(102, 51, 153));
    expect(parseCssColor("transparent")).toEqual(rgb(0, 0, 0, 0));
  });

  test("reads hex with and without alpha", () => {
    expect(parseCssColor("#fff")).toEqual(rgb(255, 255, 255));
    expect(parseCssColor("#ff000080")).toEqual(rgb(255, 0, 0, 0.5));
    expect(parseCssColor("#f008")).toEqual(rgb(255, 0, 0, 0.53));
  });

  test("reads rgb() and hsl() in both syntaxes", () => {
    expect(parseCssColor("rgb(10, 20, 30)")).toEqual(rgb(10, 20, 30));
    expect(parseCssColor("rgb(10 20 30 / 50%)")).toEqual(rgb(10, 20, 30, 0.5));
    expect(parseCssColor("rgba(100%, 0%, 0%, 0.25)")).toEqual(rgb(255, 0, 0, 0.25));
    expect(parseCssColor("hsl(120, 100%, 25%)")?.g).toBeCloseTo(127.5);
    expect(parseCssColor("hsl(0.5turn 100% 50%)")).toMatchObject({ r: 0, a: 1 });
  });

  test("rejects what the browser rejects", () => {
    for (const bad of [
      "",
      "nope",
      "#12",
      "#12345",
      "rgb(1, 2)",
      "rgb(1 2 3 4 5)",
      "hsl(1deg, 2deg, 3)",
    ])
      expect(parseCssColor(bad, false)).toBeNull();
  });
});

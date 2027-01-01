import { describe, expect, test } from "vite-plus/test";
import { transitionOf } from "../src/project/model.ts";
import { cascadeTimes, cssEase, moveStep } from "../src/editor/scene/transitionTiming.ts";

describe("cascade timing", () => {
  test("the top piece moves first, whatever order they come in", () => {
    const [low, top, middle] = cascadeTimes([300, 40, 120], 600, "in", 60);
    expect(top!.delay).toBeLessThan(middle!.delay);
    expect(middle!.delay).toBeLessThan(low!.delay);
    expect(middle!.delay - top!.delay).toBe(60);
  });

  test("bottom-up starts from the bottom", () => {
    const [low, top] = cascadeTimes([300, 40], 600, "out", 60, "bottom-up");
    expect(low!.delay).toBeLessThan(top!.delay);
  });

  test("pieces in one row move together", () => {
    const [left, right, below] = cascadeTimes([100, 102, 200], 600, "out", 60);
    expect(left!.delay).toBe(right!.delay);
    expect(below!.delay).toBeGreaterThan(left!.delay);
  });

  test("arriving pieces start after the first leave and the last lands at the end", () => {
    const tops = [10, 60, 110, 160, 210, 260, 310, 360, 410, 460];
    const leaving = cascadeTimes(tops, 500, "out", 100);
    const arriving = cascadeTimes(tops, 500, "in", 100);
    expect(arriving[0]!.delay).toBeGreaterThan(leaving[0]!.delay);
    const end = (t: { delay: number; duration: number }) => t.delay + t.duration;
    expect(Math.max(...arriving.map(end))).toBeCloseTo(500);
    expect(Math.max(...leaving.map(end))).toBeLessThanOrEqual(500);
    expect(Math.min(...arriving.map((t) => t.duration))).toBeGreaterThanOrEqual(250);
  });

  test("one piece has no stagger", () => {
    expect(cascadeTimes([50], 400, "out", 60)).toEqual([{ delay: 0, duration: 180 }]);
    expect(cascadeTimes([50], 400, "in", 60)).toEqual([{ delay: 80, duration: 320 }]);
  });
});

describe("transition options", () => {
  test("going back moves the other way", () => {
    expect(moveStep("left", 1)).toEqual({ x: -1, y: 0 });
    expect(moveStep("left", -1)).toEqual({ x: 1, y: -0 });
    expect(moveStep("up", 1)).toEqual({ x: 0, y: -1 });
  });

  test("eases become CSS timing functions", () => {
    expect(cssEase("linear")).toBe("linear");
    expect(cssEase("easeOut")).toMatch(/^linear\(0, .*, 1\)$/);
  });

  test("props read as a transition, with old projects' missing options filled in", () => {
    expect(transitionOf({ transition: "none", transitionTime: 1 })).toBeNull();
    expect(transitionOf({ transition: "fade", transitionTime: 0 })).toBeNull();
    expect(transitionOf({ transition: "cascade", transitionTime: 0.7 })).toEqual({
      kind: "cascade",
      seconds: 0.7,
      ease: "auto",
      toward: "left",
      stagger: 0.06,
      order: "top-down",
      color: "#000000",
      origin: "center",
      originX: 0.5,
      originY: 0.5,
      zoom: 1.35,
      blur: 6,
      rules: [],
      textLines: false,
    });
    expect(
      transitionOf({
        transition: "iris",
        transitionOrigin: "point",
        transitionOriginX: 25,
        transitionOriginY: 140,
        transitionZoom: "x",
      }),
    ).toMatchObject({ origin: "point", originX: 0.25, originY: 1, zoom: 1.35 });
    expect(
      transitionOf({ transition: "slide", transitionEase: "nope", transitionDirection: "up" }),
    ).toMatchObject({ ease: "auto", toward: "up", seconds: 0.5 });
    const lines = { transition: "fade", transitionTextLines: true };
    expect(transitionOf(lines)?.textLines).toBe(false);
    expect(transitionOf({ ...lines, transitionMode: "advanced" })?.textLines).toBe(true);
  });
});

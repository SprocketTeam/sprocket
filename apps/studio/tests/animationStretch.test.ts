import { describe, expect, test } from "vite-plus/test";
import {
  frameId,
  layerKeyId,
  pickedLayerSpan,
  pickedSpan,
  stretchFrames,
  stretchLayer,
  tickTimes,
  zoomed,
  type Sheet,
} from "../src/editor/panels/animation/timeline.ts";
import { shownAt } from "../src/project/keyframes.ts";

const sheet: Sheet = {
  frames: ["a", "b", "c", "d"],
  times: [0, 0.1, 0.4, 1],
  layers: [],
  events: [],
};
const firstThree = new Set([frameId(0), frameId(1), frameId(2)]);

describe("stretching selected frames", () => {
  test("the span runs from the first selected frame to where the last one ends", () => {
    const span = pickedSpan(sheet, firstThree, 1.2)!;
    expect(span).toMatchObject({ which: [0, 1, 2], start: 0, end: 1, min: 0, max: 1 });
  });

  test("fewer than two selected frames make no span", () => {
    expect(pickedSpan(sheet, new Set([frameId(0)]), 1.2)).toBeNull();
  });

  test("even spacing gives every frame the same time", () => {
    const span = pickedSpan(sheet, firstThree, 1.2)!;
    expect(stretchFrames(sheet, span, 0, 0.6, "even").times).toEqual([0, 0.2, 0.4, 1]);
  });

  test("keeping timing scales the gaps", () => {
    const span = pickedSpan(sheet, firstThree, 1.2)!;
    expect(stretchFrames(sheet, span, 0, 0.5, "keep").times).toEqual([0, 0.05, 0.2, 1]);
  });
});

describe("stretching selected layer keys", () => {
  const layered: Sheet = {
    ...sheet,
    layers: [
      { name: "Hat", keys: [{ time: 0.3, image: "x" }] },
      { name: "Eyes", keys: [0, 0.2, 0.3, 0.8].map((time) => ({ time, image: `e${time}` })) },
    ],
  };
  const keys = (...which: number[]) => new Set(which.map((i) => layerKeyId(1, i)));

  test("only the selected keys of that layer move, between the keys around them", () => {
    const span = pickedLayerSpan(layered, 1, keys(1, 2), 1.2)!;
    expect(span).toMatchObject({ which: [1, 2], start: 0.2, end: 0.8, min: 0.01, max: 0.8 });
    const next = stretchLayer(layered, 1, span, 0.2, 0.5, "keep");
    expect(next.layers[1]!.keys.map((k) => k.time)).toEqual([0, 0.2, 0.25, 0.8]);
    expect(next.layers[1]!.keys.map((k) => k.image)).toEqual(["e0", "e0.2", "e0.3", "e0.8"]);
    expect(next.layers[0]).toBe(layered.layers[0]);
    expect(next.times).toEqual(layered.times);
    const even = stretchLayer(layered, 1, span, 0.2, 0.6, "even");
    expect(even.layers[1]!.keys.map((k) => k.time)).toEqual([0, 0.2, 0.4, 0.8]);
  });

  test("keys with an unselected one between them make no span, since they'd pass it", () => {
    expect(pickedLayerSpan(layered, 1, keys(0, 2), 1.2)).toBeNull();
    expect(pickedLayerSpan(layered, 0, keys(1, 2), 1.2)).toBeNull();
  });
});

describe("the ruler", () => {
  test("labels stay apart at every zoom", () => {
    for (const perSecond of [10, 40, 160, 800, 2000]) {
      const majors = tickTimes(20, perSecond).filter((t) => t.major);
      expect((majors[1]!.t - majors[0]!.t) * perSecond).toBeGreaterThanOrEqual(64);
    }
  });

  test("zoom stays in range", () => {
    expect(zoomed(10, 1000)).toBe(10);
    expect(zoomed(2000, -1000)).toBe(2000);
    expect(zoomed(100, -10)).toBeGreaterThan(100);
  });
});

describe("animations that play over others", () => {
  const blink = {
    name: "blink",
    frames: [],
    layers: [{ name: "Lids", keys: [{ time: 1.5, image: "lids" }] }],
    times: [],
    length: 3,
    loop: true,
    over: ["idle", "run"],
  };

  test("play over the animations they list, on their own clock", () => {
    expect(shownAt([blink], "run", 0, 7.5)).toBe("blink#0/lids");
    expect(shownAt([blink], "run", 0, 7)).toBe("");
    expect(shownAt([blink], "jump", 0, 7.5)).toBe("");
  });
});

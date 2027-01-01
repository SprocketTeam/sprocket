import { describe, expect, test } from "vite-plus/test";
import {
  eventsBetween,
  eventsOf,
  formatEvent,
  formatLayer,
  formatTimes,
  frameAt,
  frameTimes,
  imageAt,
  layersOf,
  lengthOf,
  playhead,
  shownAt,
  spaceEvenly,
  type SpriteAnimation,
} from "../src/project/keyframes.ts";

describe("animation length and playhead", () => {
  test("from frames, events, or set", () => {
    expect(lengthOf({ frames: ["a", "b", "c", "d"], fps: 8 })).toBe(0.5);
    expect(lengthOf({ frames: [], events: [formatEvent({ name: "hit", time: 2 })] })).toBe(2);
    expect(lengthOf({ frames: ["a"], fps: 8, length: 3 })).toBe(3);
  });

  test("loops wrap, others stop and finish", () => {
    expect(playhead(2.5, 2, true)).toEqual({ time: 0.5, done: false });
    expect(playhead(2.5, 2, false)).toEqual({ time: 2, done: true });
    expect(playhead(1, 2, false)).toEqual({ time: 1, done: false });
  });
});

describe("timed frames", () => {
  const frames = ["a", "b", "c"];
  test("frames without times run at fps, and the last one shows as long as the others", () => {
    expect(frameTimes({ frames, fps: 4 })).toEqual([0, 0.25, 0.5]);
    expect(lengthOf({ frames, fps: 4 })).toBe(0.75);
  });

  test("times give each frame its own start; a frame without one runs at fps", () => {
    const props = { frames, times: formatTimes([0, 0.5, 0.6]) };
    expect(frameTimes(props)).toEqual([0, 0.5, 0.6]);
    expect(lengthOf(props)).toBe(0.7);
    expect(frameTimes({ frames, fps: 4, times: ["0", "", "1"] })).toEqual([0, 0.25, 1]);
    expect(frameAt([0, 0.5, 0.6], 0.55)).toBe(1);
    expect(frameAt([0, 0.5, 0.6], 0.6)).toBe(2);
  });

  test("the last frame in time has its length when the frames are out of order", () => {
    const frames = ["a", "b", "c"];
    expect(lengthOf({ frames, times: ["1", "0", "0.5"] })).toBe(1.5);
    expect(lengthOf({ frames, times: ["0", "0.5", "1"] })).toBe(1.5);
  });

  test("spacing evenly keeps the order and the end", () => {
    expect(spaceEvenly([0, 0.1, 0.9], 1.2)).toEqual([0, 0.4, 0.8]);
    expect(spaceEvenly([0.9, 0, 0.1], 1.2)).toEqual([0.8, 0, 0.4]);
  });
});

describe("image layers", () => {
  const blink = formatLayer({
    name: "Blink",
    keys: [
      { time: 1, image: "asset:closed" },
      { time: 1.1, image: "" },
    ],
  });

  test("a layer shows each key's picture from its time, and nothing before", () => {
    const [layer] = layersOf({ layers: [blink, "not json"] });
    expect(imageAt(layer!, 0.5)).toBe("");
    expect(imageAt(layer!, 1.05)).toBe("asset:closed");
    expect(imageAt(layer!, 2)).toBe("");
  });

  test("layer keys count toward the length", () => {
    expect(lengthOf({ layers: [blink] })).toBe(1.1);
  });
});

describe("events", () => {
  const events = eventsOf({
    events: [
      formatEvent({ name: "land", time: 0.5 }),
      formatEvent({ name: "step", time: 0 }),
      "not json",
      formatEvent({ name: "lift", time: 0.25 }),
    ],
  });
  const names = (from: number, to: number, loop = true) =>
    eventsBetween(events, from, to, 1, loop).map((e) => e.name);

  test("read in time order", () => {
    expect(events.map((e) => e.name)).toEqual(["step", "lift", "land"]);
  });

  test("each fires once as playback passes it, and ones at the start fire as it starts", () => {
    expect(names(-1, 0)).toEqual(["step"]);
    expect(names(0, 0.2)).toEqual([]);
    expect(names(0.2, 0.25)).toEqual(["lift"]);
    expect(names(0.25, 0.3)).toEqual([]);
  });

  test("a long tick fires every event it skips over, in order", () => {
    expect(names(0.1, 0.9)).toEqual(["lift", "land"]);
  });

  test("looping fires them again each pass, across the wrap", () => {
    expect(names(0.9, 1.3)).toEqual(["step", "lift"]);
    expect(names(0.4, 2.6)).toEqual(["land", "step", "lift", "land", "step", "lift", "land"]);
  });

  test("one that doesn't loop fires each once, up to its end", () => {
    expect(names(0.4, 5, false)).toEqual(["land"]);
    expect(names(5, 6, false)).toEqual([]);
  });
});

test("what shows: the current animation's layers and the frames of ones playing over it", () => {
  const anim = (name: string, over: string[] = []): SpriteAnimation => ({
    name,
    frames: over.length ? ["o1", "o2"] : ["a"],
    times: [0, 0.5],
    layers: layersOf({
      layers: [formatLayer({ name: "L", keys: [{ time: 0.2, image: `${name}.png` }] })],
    }),
    length: 1,
    loop: true,
    over,
  });
  const animations = [anim("run"), anim("blink", ["run"]), anim("jump")];
  expect(shownAt(animations, "run", 0.3, 2.6).split("\n")).toEqual([
    "run#0/run.png",
    "blink/1",
    "blink#0/blink.png",
  ]);
  expect(shownAt(animations, "jump", 0, 0)).toBe("");
});

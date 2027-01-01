import { describe, expect, test } from "vite-plus/test";
import { formatEvent, formatLayer } from "../src/project/keyframes.ts";
import {
  copyItems,
  eventId,
  frameEnd,
  frameId,
  itemBeside,
  itemNear,
  layerKeyId,
  moveItems,
  pasteItems,
  pickedEnd,
  rowEnds,
  sheetOf,
  shiftItems,
  snapNear,
  snapTargets,
} from "../src/editor/panels/animation/timeline.ts";

const sheet = sheetOf({
  frames: ["a", "b", "c"],
  times: ["0", "0.25", "0.5"],
  events: [formatEvent({ name: "step", time: 0 }), formatEvent({ name: "land", time: 0.5 })],
  layers: [
    formatLayer({
      name: "Blink",
      keys: [
        { time: 0.1, image: "lids" },
        { time: 0.3, image: "" },
      ],
    }),
  ],
});

describe("dragging on the timeline", () => {
  test("a drag keeps every id until it ends, and ends where moving would put things", () => {
    const picked = new Set([eventId(0), layerKeyId(0, 0), frameId(0)]);
    const shown = shiftItems(sheet, picked, 0.6);
    expect(shown.events.map((e) => e.name)).toEqual(["step", "land"]);
    expect(shown.layers[0]!.keys.map((k) => k.time)).toEqual([0.7, 0.3]);
    const moved = moveItems(sheet, picked, 0.6);
    expect(moved.sheet.times).toEqual(shown.times);
    expect(moved.sheet.events.map((e) => e.time)).toEqual(
      shown.events.map((e) => e.time).sort((a, b) => a - b),
    );
  });

  test("a row's ends match each frame's, sorted or not", () => {
    const times = [0.5, 0, 0.25, 0.25];
    expect(rowEnds(times, 1)).toEqual(times.map((_, i) => frameEnd(times, i, 1)));
  });

  test("the nearest item in reach wins over the step", () => {
    expect(snapNear(0.24, [0.25, 0.2], 0.03, 0.1)).toEqual({ time: 0.25, hit: 0.25 });
    expect(snapNear(0.14, [0.25], 0.03, 0.1)).toEqual({ time: 0.1, hit: undefined });
  });

  test("dragged items don't snap to themselves", () => {
    const targets = snapTargets(sheet, new Set([frameId(1)]), 0.4, 0.75);
    expect(targets.sort((a, b) => a - b)).toEqual([0, 0.1, 0.3, 0.4, 0.5, 0.75]);
  });
});

describe("copying on the timeline", () => {
  test("pasted frames push the ones after them on, by only as much as they need", () => {
    const copied = copyItems(sheet, new Set([frameId(0), frameId(1)]), 0.75)!;
    expect(copied).toMatchObject({ length: 0.5, frames: [{ time: 0 }, { time: 0.25 }] });
    const r = pasteItems(sheet, copied, 0.3);
    expect(r.sheet.frames).toEqual(["a", "b", "a", "b", "c"]);
    expect(r.sheet.times).toEqual([0, 0.25, 0.3, 0.55, 0.8]);
    expect(r.picked).toEqual(new Set([frameId(2), frameId(3)]));
    expect(pasteItems(sheet, copied, 2).sheet.times.slice(0, 3)).toEqual(sheet.times);
  });

  test("keys go on the layer with their name, or on a new one", () => {
    const copied = copyItems(sheet, new Set([layerKeyId(0, 0)]), 0.75)!;
    const here = pasteItems(sheet, copied, 0.3);
    expect(here.sheet.layers[0]!.keys).toEqual([
      { time: 0.1, image: "lids" },
      { time: 0.3, image: "lids" },
    ]);
    const other = pasteItems({ ...sheet, layers: [] }, copied, 0);
    expect(other.sheet.layers).toEqual([{ name: "Blink", keys: [{ time: 0, image: "lids" }] }]);
  });

  test("events are picked where they land", () => {
    const copied = copyItems(sheet, new Set([eventId(0)]), 0.75)!;
    const r = pasteItems(sheet, copied, 0.2);
    expect(r.sheet.events.map((e) => e.name)).toEqual(["step", "step", "land"]);
    expect(r.picked).toEqual(new Set([eventId(1)]));
  });

  test("a duplicate goes right after what it copies", () => {
    expect(pickedEnd(sheet, new Set([frameId(0), frameId(1)]), 0.75, 0.05)).toBe(0.5);
    expect(pickedEnd(sheet, new Set([eventId(1)]), 0.75, 0.05)).toBe(0.55);
  });

  test("nothing picked copies nothing", () => {
    expect(copyItems(sheet, new Set(), 1)).toBeNull();
  });
});

describe("the timeline from the keyboard", () => {
  test("goes along a row, and to the nearest item on the next row that has any", () => {
    expect(itemBeside(sheet, frameId(1), "next")).toBe(frameId(2));
    expect(itemBeside(sheet, frameId(2), "next")).toBeUndefined();
    expect(itemBeside(sheet, frameId(1), "down")).toBe(layerKeyId(0, 1));
    expect(itemBeside(sheet, frameId(2), "up")).toBe(eventId(1));
    expect(itemBeside({ ...sheet, times: [], frames: [] }, eventId(0), "down")).toBe(
      layerKeyId(0, 0),
    );
  });

  test("starts at the frame nearest the playhead", () => {
    expect(itemNear(sheet, 0.4)).toBe(frameId(2));
    expect(itemNear({ frames: [], times: [], layers: [], events: [] }, 0)).toBeUndefined();
  });
});

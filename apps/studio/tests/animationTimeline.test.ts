import { describe, expect, test } from "vite-plus/test";
import { formatEvent, formatLayer, lengthOf } from "../src/project/keyframes.ts";
import {
  addEvent,
  addFrames,
  deleteItems,
  eventId,
  frameId,
  layerKeyId,
  moveItems,
  propsOf,
  sheetOf,
  spaceFrames,
} from "../src/editor/panels/animation/timeline.ts";

const props = {
  frames: ["a", "b", "c"],
  fps: 4,
  events: [formatEvent({ name: "step", time: 0 }), formatEvent({ name: "land", time: 0.5 })],
  layers: [formatLayer({ name: "Blink", keys: [{ time: 0.6, image: "asset:lids" }] })],
};

describe("the animation timeline", () => {
  test("frames without times get them from fps, and keep them once written", () => {
    const sheet = sheetOf(props);
    expect(sheet.times).toEqual([0, 0.25, 0.5]);
    expect(sheetOf({ ...props, ...propsOf(sheet) }).times).toEqual([0, 0.25, 0.5]);
  });

  test("moving picks frames, events and layer keys together, and follows events that pass others", () => {
    const sheet = sheetOf(props);
    const picked = new Set([frameId(1), eventId(0), layerKeyId(0, 0)]);
    const r = moveItems(sheet, picked, 0.6);
    expect(r.sheet.times).toEqual([0, 0.85, 0.5]);
    expect(r.sheet.events.map((e) => [e.name, e.time])).toEqual([
      ["land", 0.5],
      ["step", 0.6],
    ]);
    expect(r.picked).toEqual(new Set([frameId(1), eventId(1), layerKeyId(0, 0)]));
    expect(r.sheet.layers[0]!.keys[0]!.time).toBe(1.2);
  });

  test("nothing moves before the start", () => {
    const r = moveItems(sheetOf(props), new Set([frameId(2)]), -5);
    expect(r.sheet.times).toEqual([0, 0.25, 0]);
  });

  test("deleting a frame takes its picture out", () => {
    const sheet = deleteItems(sheetOf(props), new Set([frameId(0), eventId(1)]));
    expect(sheet.frames).toEqual(["b", "c"]);
    expect(sheet.times).toEqual([0.25, 0.5]);
    expect(sheet.events.map((e) => e.name)).toEqual(["step"]);
  });

  test("a new event gets a free name and is picked where it lands", () => {
    const r = addEvent(sheetOf(props), 0.25);
    expect(r.sheet.events.map((e) => e.name)).toEqual(["step", "event", "land"]);
    expect(r.id).toBe(eventId(1));
    expect(addEvent(r.sheet, 0.3).sheet.events[2]!.name).toBe("event2");
  });

  test("added frames follow the last one at its spacing", () => {
    expect(addFrames(sheetOf(props), ["d", "e"]).times).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(addFrames(sheetOf({}), ["a", "b"]).times).toEqual([0, 0.125]);
  });

  test("spacing evenly spreads every frame to the end, or picked ones up to the next frame", () => {
    const uneven = { ...sheetOf(props), times: [0, 0.1, 0.2] };
    expect(spaceFrames(uneven, new Set(), 0.9).times).toEqual([0, 0.3, 0.6]);
    const four = { ...uneven, frames: ["a", "b", "c", "d"], times: [0, 0.1, 0.15, 0.8] };
    expect(spaceFrames(four, new Set([frameId(0), frameId(1), frameId(2)]), 1).times).toEqual([
      0, 0.267, 0.533, 0.8,
    ]);
  });

  test("written props keep the animation's length", () => {
    const written = { ...props, ...propsOf(sheetOf(props)) };
    expect(lengthOf(written)).toBe(lengthOf(props));
  });
});

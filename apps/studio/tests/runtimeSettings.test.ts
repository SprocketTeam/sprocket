import { expect, test } from "vite-plus/test";
import { ticksFor } from "../src/project/runtimeSettings.ts";

test("a frame runs once, for as long as it took", () => {
  expect(ticksFor({}, 0.02)).toEqual({ count: 1, dt: 0.02 });
});

test("faster time runs more ticks, each no longer than the frame", () => {
  expect(ticksFor({ gameSpeed: 2 }, 0.02)).toEqual({ count: 2, dt: 0.02 });
  expect(ticksFor({ gameSpeed: 0.5 }, 0.02)).toEqual({ count: 1, dt: 0.01 });
  expect(ticksFor({ gameSpeed: 2, ticksPerFrame: 2 }, 0.02)).toEqual({ count: 4, dt: 0.01 });
});

test("values out of range, or of the wrong kind, can't stop or flood the project", () => {
  expect(ticksFor({ gameSpeed: 0, ticksPerFrame: 0 }, 0.1).count).toBe(1);
  expect(ticksFor({ gameSpeed: 0 }, 0.1).dt).toBeCloseTo(0.01);
  expect(ticksFor({ gameSpeed: 1e9, ticksPerFrame: 1e9 }, 0.1).count).toBe(32);
  expect(ticksFor({ gameSpeed: NaN, ticksPerFrame: "9" }, 0.1)).toEqual({ count: 1, dt: 0.1 });
});

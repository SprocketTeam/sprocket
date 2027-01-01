import { expect, test } from "vite-plus/test";
import { snapToBoxes, toStep } from "../src/editor/scene/snap.ts";
import { gridStep } from "../src/editor/scene/viewMath.ts";
import { checkSettingsSection } from "../src/settings/schema.ts";

const wall = { x: 100, y: 100, w: 50, h: 50 };

test("a node lines up with the nearest edge or middle within reach", () => {
  const near = snapToBoxes({ x: 153, y: 98, w: 20, h: 20 }, [wall], 6);
  expect(near).toMatchObject({ x: -3, y: 2 });
  expect(snapToBoxes({ x: 112, y: 200, w: 20, h: 20 }, [wall], 6)).toMatchObject({ x: 3, y: null });
  expect(snapToBoxes({ x: 160, y: 200, w: 20, h: 20 }, [wall], 6).lines).toEqual([]);
});

test("the line runs across both nodes", () => {
  const { lines } = snapToBoxes({ x: 98, y: 200, w: 20, h: 20 }, [wall], 6);
  expect(lines).toEqual([{ axis: "x", at: 100, from: 100, to: 220 }]);
});

test("along one axis, the other is left alone", () => {
  expect(snapToBoxes({ x: 98, y: 98, w: 9, h: 9 }, [wall], 6, ["x"])).toMatchObject({
    x: 2,
    y: null,
  });
});

test("steps go to the grid, and the dots follow its size", () => {
  expect(toStep(37, 10)).toBe(40);
  expect(toStep(-7, 16)).toBe(0);
  expect(gridStep(1, 20) % 20).toBe(0);
});

test("a grid size that isn't usable is left out of the settings", () => {
  expect(checkSettingsSection("general", { "scene.snapStep": 0, "scene.snapGrid": true })).toEqual({
    "scene.snapGrid": true,
  });
});

import { expect, test } from "vite-plus/test";
import { DEVICES, fitScale } from "../src/editor/scene/devices.ts";

test("a device's screen scales down to fit the room, and never up", () => {
  expect(fitScale(DEVICES.phone.size, { width: 2000, height: 2000 })).toBe(1);
  expect(fitScale(DEVICES.phone.size, { width: 2000, height: 422 })).toBe(0.5);
  expect(fitScale(DEVICES.desktop.size, { width: 320, height: 800 })).toBe(0.25);
  // Before the view is measured.
  expect(fitScale(DEVICES.phone.size, { width: 0, height: 0 })).toBe(1);
});

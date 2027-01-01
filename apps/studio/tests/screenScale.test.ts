import { expect, test } from "vite-plus/test";
import { frameCap } from "../src/editor/scene/frameCap.ts";
import { fitScale } from "../src/editor/scene/screen/fitScale.ts";

function framesRun(screen: number, max: number, seconds = 10) {
  const due = frameCap();
  let ran = 0;
  for (let i = 0; i < screen * seconds; i++) if (due(5000 + (i * 1000) / screen, max)) ran++;
  return ran / seconds;
}

test("Max FPS keeps the average, whatever the screen's own rate", () => {
  expect(framesRun(60, 0)).toBe(60);
  expect(framesRun(60, 30)).toBeCloseTo(30, 0);
  expect(framesRun(144, 60)).toBeCloseTo(60, 0);
  expect(framesRun(60, 45)).toBeCloseTo(45, 0);
  expect(framesRun(60, 120)).toBe(60);
});

test("whole-number scaling fits the largest whole number of device pixels", () => {
  expect(fitScale(2.7, false, 1)).toBe(2.7);
  expect(fitScale(2.7, true, 1)).toBe(2);
  expect(fitScale(3, true, 1)).toBe(3);
  expect(fitScale(1.8, true, 2)).toBe(1.5);
  expect(fitScale(0.6, true, 1)).toBe(0.6);
});

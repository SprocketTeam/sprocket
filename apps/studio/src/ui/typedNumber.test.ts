import { expect, test } from "vite-plus/test";
import { typedNumber } from "./typedNumber.ts";

test("reads the number out of stray characters", () => {
  expect(typedNumber("80")).toBe(80);
  expect(typedNumber("80 %")).toBe(80);
  expect(typedNumber("80]")).toBe(80);
  expect(typedNumber(" 0.4s")).toBe(0.4);
  expect(typedNumber(".5")).toBe(0.5);
  expect(typedNumber("-2")).toBe(-2);
  expect(typedNumber("1.")).toBe(1);
});

test("nothing without a number", () => {
  expect(typedNumber("")).toBeUndefined();
  expect(typedNumber("%")).toBeUndefined();
  expect(typedNumber("abc")).toBeUndefined();
});

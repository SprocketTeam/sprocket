import { expect, test } from "vite-plus/test";
import { maskClip } from "../src/project/mask.ts";
import { createNode } from "../src/project/model.ts";
import { defaultsOf } from "../src/project/style.ts";

test("a mask clips to its box, measured from its anchor", () => {
  const p = { ...defaultsOf("Mask2D"), ...createNode("Mask2D", "Mask").props };
  expect(maskClip({ ...p, width: 100, height: 40 })).toBe("inset(-20px -50px -20px -50px)");
  expect(maskClip({ ...p, width: 100, height: 40, anchor: "left", borderRadius: 6 })).toBe(
    "inset(-20px -100px -20px 0px round 6px)",
  );
});

test("a circle fits its width and height, and a size below 0 hides everything", () => {
  const p = { ...defaultsOf("Mask2D"), shape: "circle", width: 80, height: 40 };
  expect(maskClip(p)).toBe("ellipse(40px 20px at 0px 0px)");
  expect(maskClip({ ...p, anchor: "top-left" })).toBe("ellipse(40px 20px at 40px 20px)");
  expect(maskClip({ ...p, width: -5 })).toBe("ellipse(0px 20px at 0px 0px)");
});

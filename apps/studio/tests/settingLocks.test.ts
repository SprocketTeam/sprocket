import { expect, test } from "vite-plus/test";
import { DEFAULTS } from "../src/settings/schema.ts";
import { applyLocks } from "../src/settings/locks.ts";

const env = { systemDark: false };

test("Reduce motion turns Always animate off while it's on", () => {
  const chosen = { ...DEFAULTS, "accessibility.forceMotion": true };
  expect(applyLocks(chosen, env)["accessibility.forceMotion"]).toBe(true);
  const reduced = applyLocks({ ...chosen, "accessibility.reduceMotion": true }, env);
  expect(reduced["accessibility.forceMotion"]).toBe(false);
  expect(reduced["accessibility.reduceMotion"]).toBe(true);
});

test("Nothing locked leaves the values as they are", () => {
  expect(applyLocks(DEFAULTS, env)).toBe(DEFAULTS);
});

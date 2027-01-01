import { expect, test } from "vite-plus/test";
import { preferencesFrom } from "../src/preferences.ts";

test("the server draws the page with the cookies it always had", () => {
  const shown = (cookie?: string) => {
    const { colorScheme, blocks, motion } = preferencesFrom(cookie);
    return [colorScheme.get().value, blocks.get().value, motion.get().value];
  };
  expect(
    shown("a=1; sprocket-theme=dark; sprocket-blocks=colorful; sprocket-motion=reduce"),
  ).toEqual(["dark", "colorful", "reduce"]);
  expect(shown("sprocket-motion=full")).toEqual(["system", "auto", "full"]);
  expect(shown("sprocket-theme=purple; sprocket-blocks=;")).toEqual(["system", "auto", "system"]);
  expect(shown()).toEqual(["system", "auto", "system"]);
});

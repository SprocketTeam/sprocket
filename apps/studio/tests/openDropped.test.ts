import { expect, test } from "vite-plus/test";
import { droppedKind } from "../src/editor/shell/openDropped.ts";

test("dropped files go where they belong", () => {
  const kinds = Object.fromEntries(
    [
      "Game.sprocket",
      "Game.SPROCKET",
      "old.zip",
      "settings.json",
      "ext.ts",
      "ext.mjs",
      "a.png",
      "b",
    ].map((name) => [name, droppedKind({ name })]),
  );
  expect(kinds).toEqual({
    "Game.sprocket": "project",
    "Game.SPROCKET": "project",
    "old.zip": "project",
    "settings.json": "settings",
    "ext.ts": "extension",
    "ext.mjs": "extension",
    "a.png": "asset",
    b: "asset",
  });
});

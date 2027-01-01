import { describe, expect, test } from "vite-plus/test";
import type { Project } from "../src/project/model.ts";
import { browseItems, itemKey, pathOf } from "../src/ui/imageBrowser.ts";

const project = {
  scenes: [],
  folders: [
    { id: "art", name: "Art" },
    { id: "walk", name: "Walk", parent: "art" },
    { id: "empty", name: "Empty" },
  ],
  assets: [
    { id: "b", name: "b.png", type: "image/png", size: 1 },
    { id: "a", name: "a.png", type: "image/png", size: 1 },
    { id: "w2", name: "walk 10.png", type: "image/png", size: 1, folder: "walk" },
    { id: "w1", name: "walk 2.png", type: "image/png", size: 1, folder: "walk" },
    { id: "s", name: "jump.mp3", type: "audio/mpeg", size: 1 },
  ],
} as unknown as Project;

describe("image browser", () => {
  test("the top shows None, folders holding images, then images by name", () => {
    expect(browseItems(project, undefined, "", true).map(itemKey)).toEqual([
      "none",
      "folder:art",
      "asset:a",
      "asset:b",
    ]);
    expect(browseItems(project, "walk", "", true).map(itemKey)).toEqual(["asset:w1", "asset:w2"]);
  });

  test("search finds images in every folder", () => {
    expect(browseItems(project, undefined, "WALK", true).map(itemKey)).toEqual([
      "asset:w1",
      "asset:w2",
    ]);
  });

  test("opens at the folder of the current image", () => {
    expect(pathOf(project, "asset:w1")).toEqual(["art", "walk"]);
    expect(pathOf(project, "")).toEqual([]);
  });
});

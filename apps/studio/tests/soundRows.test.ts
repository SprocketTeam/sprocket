import { expect, test } from "vite-plus/test";
import { fileRows } from "../src/project/folders.ts";
import { createNode, type Asset } from "../src/project/model.ts";
import { oneScene } from "./project.ts";

test("sound assets show as sound rows beside images, by name", () => {
  const assets: Asset[] = [
    { id: "b", name: "b.png", type: "image/png", size: 1 },
    { id: "a", name: "a.mp3", type: "audio/mpeg", size: 1 },
  ];
  const project = { ...oneScene(createNode("Panel", "Main")), assets };
  const rows = fileRows(project, new Set()).filter((r) => r.kind !== "scene");
  expect(rows.map((r) => [r.kind, r.id])).toEqual([
    ["sound", "a"],
    ["image", "b"],
  ]);
});

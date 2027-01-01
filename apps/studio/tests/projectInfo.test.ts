import { expect, test } from "vite-plus/test";
import { projectSize } from "../src/editor/projects/projectInfo.ts";
import { createNode, type Project } from "../src/project/model.ts";
import { oneScene } from "./project.ts";

test("a project's size is its code with its images, sounds, and fonts", () => {
  const project: Project = {
    ...oneScene(createNode("Group2D", "Main"), "2d"),
    assets: [
      { id: "a", name: "cat.png", type: "image/png", size: 1000 },
      { id: "b", name: "dog.png", type: "image/png", size: 500 },
      { id: "c", name: "jump.wav", type: "audio/wav", size: 2000 },
    ],
  };
  const size = projectSize(project);
  expect(size.images).toEqual({ count: 2, bytes: 1500 });
  expect(size.sounds).toEqual({ count: 1, bytes: 2000 });
  expect(size.fonts).toEqual({ count: 0, bytes: 0 });
  expect(size.code).toBeGreaterThan(0);
  expect(size.total).toBe(size.code + 3500);
});

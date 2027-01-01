import { describe, expect, test } from "vite-plus/test";
import { makeTemplateNow } from "../src/project/templateFetch.ts";
import { platformer } from "../src/project/games/platformer.ts";
import { thumbnailOf } from "../src/project/thumbnail.ts";
import { createNode } from "../src/project/model.ts";
import { oneScene } from "./project.ts";

describe("thumbnailOf", () => {
  test("the Platformer shows a picture", () => {
    expect(thumbnailOf(platformer())).toMatch(/^asset:/);
  });

  test("a project with no pictures has none", () => {
    expect(thumbnailOf(makeTemplateNow("empty"))).toBeUndefined();
  });

  test("a Sprite wins over scenery", () => {
    const sky = createNode("Shape2D", "Sky");
    sky.props.image = "https://example.com/sky.png";
    const hero = createNode("Sprite", "Hero");
    hero.props.image = "asset:hero";
    const root = createNode("Node", "Root");
    root.children.push(sky, hero);
    const project = oneScene(root, "2d");
    expect(thumbnailOf(project)).toBe("asset:hero");
  });
});

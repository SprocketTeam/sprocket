import { describe, expect, test } from "vite-plus/test";
import { playChangeList } from "../src/editor/scene/playChanges.ts";
import { createNode, defaultsFor, SCENE_SETTINGS, type Project } from "../src/project/model.ts";

const project = (): Project => {
  const root = createNode("Group2D", "Main");
  root.children.push({ ...createNode("Sprite", "Star"), id: "star" });
  return {
    name: "Test",
    type: "game",
    scenes: [{ id: "main", name: "Main", root, settings: defaultsFor(SCENE_SETTINGS["2d"]) }],
    settings: {},
  };
};

describe("changes made while playing", () => {
  test("lists each changed thing once", () => {
    const before = project();
    const after = structuredClone(before);
    const star = after.scenes[0]!.root!.children[0]!;
    star.props = { ...star.props, x: 50 };
    star.fields = { s: { speed: 3 } };
    after.scenes[0]!.settings = { ...after.scenes[0]!.settings, background: "#000" };
    after.settings = { width: 100 };
    expect(playChangeList(before, after).map(({ what, status }) => ({ what, status }))).toEqual([
      { what: "Main settings", status: "modified" },
      { what: "Main/Main/Star", status: "modified" },
      { what: "Project settings", status: "modified" },
    ]);
  });

  test("a new scene is one change, not one per node", () => {
    const before = project();
    const after = structuredClone(before);
    after.scenes.push({ ...structuredClone(before.scenes[0]!), id: "other", name: "Other" });
    expect(playChangeList(before, after).map(({ what, status }) => ({ what, status }))).toEqual([
      { what: "Other", status: "added" },
    ]);
  });

  test("a changed node diffs its props and script variable values", () => {
    const before = project();
    const after = structuredClone(before);
    const star = after.scenes[0]!.root!.children[0]!;
    star.props = { ...star.props, x: 50 };
    star.fields = { s: { speed: 3 } };
    const [change] = playChangeList(before, after);
    expect(change?.after).toContain("x: 50");
    expect(change?.after).toContain("s.speed: 3");
    expect(change?.before).not.toContain("speed");
  });
});

import { describe, expect, test } from "vite-plus/test";
import { createNode, findNode, type Project, type SceneNode } from "../src/project/model.ts";
import {
  findPropMatches,
  findSceneNameMatches,
  replaceProps,
  replacePropsCounting,
  searchPattern,
} from "../src/project/propSearch.ts";

const sprite = (name: string, props: SceneNode["props"] = {}): SceneNode => ({
  ...createNode("Sprite", name),
  props,
});

const project: Project = {
  schema: 1,
  name: "Test",
  type: "app",
  scenes: [
    {
      id: "a",
      name: "Main",
      root: {
        ...createNode("Group2D", "Main"),
        children: [
          sprite("Sky1", { layer: "Background1" }),
          sprite("Sky2", { layer: "Background2" }),
          sprite("Hero", { layer: "Default" }),
        ],
      },
      settings: {},
    },
    {
      id: "b",
      name: "Cloud",
      root: {
        ...createNode("Group2D", "Cloud"),
        children: [sprite("Wisp", { layer: "Background2" })],
      },
      settings: {},
    },
  ],
  settings: {},
};

const layers = (p: Project) =>
  p.scenes.flatMap((s) => [s.root!, ...s.root!.children].map((n) => n.props.layer));

describe("searching properties", () => {
  test("finds names and layers across scenes", () => {
    const found = findPropMatches(project, searchPattern("Background"));
    expect(found.map((r) => [r.scene.name, r.node.name, r.matches.map((m) => m.key)])).toEqual([
      ["Main", "Sky1", ["layer"]],
      ["Main", "Sky2", ["layer"]],
      ["Cloud", "Wisp", ["layer"]],
    ]);
    expect(findPropMatches(project, searchPattern("sky"))[0]!.matches[0]!.key).toBe("name");
    expect(findPropMatches(project, searchPattern("sky", { matchCase: true }))).toEqual([]);
  });

  test("Replace All moves two layers into one, everywhere", () => {
    const pattern = searchPattern("Background\\d", { regex: true })!;
    const next = replaceProps(project, pattern, "All Backgrounds", { regex: true });
    expect(layers(next)).toEqual([
      "",
      "All Backgrounds",
      "All Backgrounds",
      "Default",
      "",
      "All Backgrounds",
    ]);
    expect(layers(project)).toContain("Background1");
  });

  test("a target limits the change to one node and prop", () => {
    const pattern = searchPattern("Background")!;
    const sky = findNode(project.scenes[0]!.root, project.scenes[0]!.root!.children[0]!.id)!;
    const next = replaceProps(project, pattern, "Far", {
      sceneId: "a",
      nodeId: sky.id,
      key: "layer",
    });
    expect(layers(next)).toEqual(["", "Far1", "Background2", "Default", "", "Background2"]);
  });

  test("a taken or blank name is left alone, and nothing changed returns the same project", () => {
    const pattern = searchPattern("Sky1")!;
    expect(replaceProps(project, pattern, "Sky2")).toBe(project);
    expect(replaceProps(project, pattern, "")).toBe(project);
    expect(replaceProps(project, searchPattern("zzz")!, "x")).toBe(project);
    const renamed = replaceProps(project, pattern, "Cloud1");
    expect(renamed.scenes[0]!.root!.children[0]!.name).toBe("Cloud1");
  });

  test("replaces literally unless it's a regular expression", () => {
    const next = replaceProps(project, searchPattern("Background1")!, "$&!");
    expect(next.scenes[0]!.root!.children[0]!.props.layer).toBe("$&!");
    const regex = replaceProps(
      project,
      searchPattern("(Background)1", { regex: true })!,
      "$1 One",
      {
        regex: true,
      },
    );
    expect(regex.scenes[0]!.root!.children[0]!.props.layer).toBe("Background One");
  });

  test("counts the matches it had to skip", () => {
    const count = (query: string, to: string) =>
      replacePropsCounting(project, searchPattern(query)!, to).skipped;
    expect(count("Sky1", "Sky2")).toBe(1);
    expect(count("Main", "Cloud")).toBe(1);
    expect(count("Wisp", "Puff")).toBe(0);
  });

  test("a name with spaces is found and replaced as code writes it", () => {
    const spaced: Project = {
      ...project,
      scenes: [
        {
          ...project.scenes[0]!,
          name: "High Score Page",
          root: { ...createNode("Group2D", "Main"), children: [sprite("my score text")] },
        },
      ],
    };
    const pattern = searchPattern("my_score")!;
    expect(findPropMatches(spaced, pattern)[0]!.matches[0]).toMatchObject({
      text: "my score text",
      start: 0,
      end: 8,
    });
    expect(findSceneNameMatches(spaced, searchPattern("high_score"))).toHaveLength(1);
    const names = (p: Project) => p.scenes[0]!.root!.children.map((n) => n.name);
    expect(names(replaceProps(spaced, pattern, "points"))).toEqual(["points text"]);
    const regex = searchPattern("(my)_score", { regex: true })!;
    expect(names(replaceProps(spaced, regex, "$1 points", { regex: true }))).toEqual([
      "my points text",
    ]);
  });
});

import { describe, expect, test } from "vite-plus/test";
import {
  DEFAULT_LAYERS,
  drawOrder,
  drawPasses,
  layerChoices,
  layersAfterRename,
  projectLayers,
  renameLayer,
  renamedLayer,
  type DrawNode,
} from "../src/project/layers.ts";
import {
  allNodes,
  createNode,
  PROJECT_SETTINGS,
  settingsOf,
  type Project,
} from "../src/project/model.ts";
import { expandTree } from "../src/project/instances.ts";
import { TEMPLATES } from "../src/project/templates.ts";
import { drawTree } from "../src/editor/scene/drawPlan.ts";
import { choiceMenu, readExpr } from "../src/blocks/serialize.ts";

const n = (id: string, own: Partial<DrawNode> = {}, children: DrawNode[] = []): DrawNode => ({
  id,
  body: true,
  children,
  ...own,
});

describe("draw order", () => {
  test("a sibling higher in the tree draws on top, and a node draws under its children", () => {
    const tree = n("root", { body: false }, [n("a", {}, [n("a1"), n("a2")]), n("b")]);
    expect(drawOrder([tree], DEFAULT_LAYERS)).toEqual(["b", "a", "a2", "a1"]);
  });

  test("layer comes first, then order, then the tree", () => {
    const tree = n("root", { body: false }, [
      n("hud", { layer: "Foreground" }),
      n("player", { order: 1 }),
      n("platform"),
      n("sky", { layer: "Background" }),
    ]);
    expect(drawOrder([tree], DEFAULT_LAYERS)).toEqual(["sky", "platform", "player", "hud"]);
  });

  test("children take their parent's layer, and add their order to its order", () => {
    const tree = n("root", { body: false }, [
      n("front", { layer: "Foreground" }, [n("inside"), n("back", { layer: "Background" })]),
      n("high", { order: 2 }, [n("higher", { order: 1 })]),
      n("plain", { order: 2 }),
    ]);
    expect(drawPasses([tree], DEFAULT_LAYERS).map((p) => [p.layer, p.order, p.draw])).toEqual([
      ["Background", 0, ["back"]],
      ["Default", 2, ["plain", "high"]],
      ["Default", 3, ["higher"]],
      ["Foreground", 0, ["front", "inside"]],
    ]);
  });

  test("a pass walks only what's above its bodies", () => {
    const tree = n("root", { body: false }, [
      n("group", { body: false }, [n("sky", { layer: "Background" })]),
      n("other"),
    ]);
    const [background, rest] = drawPasses([tree], DEFAULT_LAYERS);
    expect(background!.walk).toEqual(["root", "group", "sky"]);
    expect(rest!.walk).toEqual(["root", "other"]);
  });

  test("a layer that's gone draws on Default", () => {
    const tree = n("root", { body: false }, [n("lost", { layer: "Gone" }), n("kept")]);
    const passes = drawPasses([tree], DEFAULT_LAYERS);
    expect(passes).toHaveLength(1);
    expect(passes[0]!.layer).toBe("Default");
    expect(passes[0]!.draw).toEqual(["kept", "lost"]);
  });
});

describe("the layers setting", () => {
  test("defaults to Background, Default and Foreground", () => {
    expect(settingsOf(PROJECT_SETTINGS, {}).layers).toEqual([
      "Background",
      "Default",
      "Foreground",
    ]);
    expect(projectLayers({})).toEqual(DEFAULT_LAYERS);
  });

  test("drops blanks and repeats, and offers Default first", () => {
    const layers = projectLayers({ layers: ["Sky", " ", "Default", "Sky", "Front"] });
    expect(layers).toEqual(["Sky", "Default", "Front"]);
    expect(layerChoices(layers)).toEqual(["Default", "Sky", "Front"]);
  });

  test("a rename moves the layer's nodes with it", () => {
    expect(renamedLayer(["A", "B"], ["A", "C"])).toEqual(["B", "C"]);
    expect(renamedLayer(["A", "B"], ["A"])).toBeUndefined();
    expect(renamedLayer(["A", "B"], ["B", "A"])).toBeUndefined();
    const sprite = { ...createNode("Sprite", "Player"), props: { layer: "B" } };
    const project: Project = {
      schema: 1,
      name: "Test",
      type: "game",
      scenes: [
        {
          id: "s",
          name: "Main",
          root: { ...createNode("Group2D", "Main"), children: [sprite] },
          settings: {},
        },
      ],
      settings: {},
    };
    const renamed = renameLayer(project, "B", "C");
    expect(renamed.scenes[0]!.root!.children[0]!.props.layer).toBe("C");
  });
});

describe("merging layers", () => {
  const onLayer = (name: string, layer: string) => ({
    ...createNode("Sprite", name),
    props: { layer },
  });
  const project: Project = {
    schema: 1,
    name: "Test",
    type: "game",
    scenes: [
      {
        id: "a",
        name: "Main",
        root: {
          ...createNode("Group2D", "Main"),
          children: [onLayer("Sky1", "Background1"), onLayer("Sky2", "Background2")],
        },
        settings: {},
      },
      {
        id: "b",
        name: "Cloud",
        root: {
          ...createNode("Group2D", "Cloud"),
          children: [
            { ...onLayer("Wisp", "Background2"), children: [onLayer("Deep", "Background1")] },
          ],
        },
        settings: {},
        folder: "templates",
      },
    ],
    settings: {},
  };

  test("renaming onto an existing layer is a merge", () => {
    const before = ["Background1", "Background2", "Default"];
    expect(renamedLayer(before, ["Background1", "Background1", "Default"])).toEqual([
      "Background2",
      "Background1",
    ]);
    expect(renamedLayer(before, ["Background1", " ", "Default"])).toBeUndefined();
    expect(renamedLayer(before, ["Background1", "Background2 ", "Default"])).toBeUndefined();
  });

  test("the renamed layer leaves the list and the target keeps its place", () => {
    const before = ["Sky", "Default", "Front"];
    expect(layersAfterRename(before, ["Sky", "Default", "Sky"])).toEqual(["Sky", "Default"]);
    expect(layersAfterRename(before, ["Default", "Default", "Front"])).toEqual([
      "Default",
      "Front",
    ]);
    expect(layersAfterRename(before, ["Sky", "Default", "Back"])).toEqual([
      "Sky",
      "Default",
      "Back",
    ]);
  });

  test("moves every node on both layers to one, in every scene and prefab", () => {
    const merged = renameLayer(
      renameLayer(project, "Background1", "All Backgrounds"),
      "Background2",
      "All Backgrounds",
    );
    const layers = merged.scenes.flatMap((s) => allNodes(s.root).map((n) => n.props.layer));
    expect(layers).toEqual([
      "",
      "All Backgrounds",
      "All Backgrounds",
      "",
      "All Backgrounds",
      "All Backgrounds",
    ]);
  });

  test("merging one layer into another moves its nodes and leaves the rest", () => {
    const merged = renameLayer(project, "Background2", "Background1");
    const layers = merged.scenes.flatMap((s) => allNodes(s.root).map((n) => n.props.layer));
    expect(layers).toEqual(["", "Background1", "Background1", "", "Background1", "Background1"]);
    expect(renameLayer(project, "Missing", "Background1")).toEqual(project);
  });
});

describe("the Platformer", () => {
  test("draws the Sky at the bottom and the Player over the level", () => {
    const project = TEMPLATES.find((t) => t.id === "platformer")!.make();
    const game = project.scenes.find((s) => s.name === "Game")!;
    const root = expandTree(project, game.root).root!;
    const tree = drawTree({ key: root.id, node: root, group: "" }, null, [], false)!;
    const names = new Map(allNodes(root).map((n) => [n.id, n.name]));
    const order = drawOrder([tree], projectLayers(project.settings)).map((id) => names.get(id));
    expect(order[0]).toBe("Sky");
    const platforms = order.flatMap((n, i) =>
      /^(Ground|Platform|Water)/.test(n ?? "") ? [i] : [],
    );
    expect(platforms.length).toBeGreaterThan(0);
    expect(order.indexOf("Player")).toBeGreaterThan(Math.max(...platforms));
    expect(order).not.toContain("HUD");
  });
});

test("a picked layer in a block reads back as text", () => {
  expect(readExpr({ ...choiceMenu("Foreground"), id: "c" })).toEqual({
    kind: "text",
    id: "c",
    value: "Foreground",
  });
});

import { check, registerExtension } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import {
  addModifier,
  allNodes,
  allScripts,
  classChain,
  isStyleProp,
  modifiersFor,
  modifiersOf,
  copyNode,
  createNode,
  NODE_TYPES,
  nodeSpec,
  canPlace,
  removeAttribute,
  reparentNode,
  sceneInfo,
  shiftNode,
  specOf,
  mainFile,
  sceneKind,
  type SceneNode,
} from "../src/project/model.ts";
import { cloudBlocks } from "../src/cloud/blocks.ts";
import { networking } from "../src/networking/extension.ts";
import { fromFile, toFile } from "../src/project/files.ts";
import { defaultsOf } from "../src/project/style.ts";
import { TEMPLATES } from "../src/project/templates.ts";
import { oneScene, attach, rootOf } from "./project.ts";
import { counter } from "./smallProjects.ts";

registerExtension(networking);
registerExtension(cloudBlocks);

function scene(): SceneNode {
  const root = createNode("Container", "Main");
  root.children = [createNode("Label", "A"), createNode("Button", "B"), createNode("Panel", "C")];
  return root;
}

describe("modifiers", () => {
  test("a node only has the props of the modifiers it has", () => {
    const sprite = createNode("Sprite", "S");
    expect(sprite.props["physics.gravity"]).toBeUndefined();
    const moving = addModifier(sprite, "Physics");
    expect(moving.modifiers).toEqual(["Physics"]);
    expect(moving.props["physics.gravity"]).toBe(0);
    expect(specOf(moving).signals.some((s) => s.name === "hitEdge")).toBe(true);
    const back = removeAttribute(moving, "Physics");
    expect(back.modifiers).toBeUndefined();
    expect(back.props["physics.gravity"]).toBeUndefined();
  });

  test("modifiers only go on the classes they're for", () => {
    expect(modifiersFor("Sprite")).toEqual(["Collider", "Physics", "Audio", "Draggable"]);
    expect(modifiersFor("Group2D")).toEqual(["Physics", "Audio"]);
    expect(modifiersFor("Node")).toContain("Audio");
    expect(modifiersFor("Animation")).toContain("Audio");
    expect(modifiersFor("Label")).toEqual(["Tooltip", "Audio"]);
    expect(addModifier(createNode("Label", "L"), "Physics").modifiers).toBeUndefined();
  });

  test("an Audio node is a plain node with the Audio component built in", () => {
    const music = createNode("Audio", "Music");
    expect(modifiersOf(music)).toEqual(["Audio"]);
    expect(music.modifiers).toBeUndefined();
    expect(music.props).toMatchObject({ "audio.sounds": [] });
    expect(specOf(music).signals.map((s) => s.name)).toContain("finished");
    expect(removeAttribute(music, "Audio")).toBe(music);
  });

  test("style props aren't modifiers: every control takes them, and a new node sets none", () => {
    const panel = createNode("Panel", "P");
    expect(modifiersOf(panel)).toEqual([]);
    expect(panel.props.paddingX).toBeUndefined();
    expect(defaultsOf("Panel")).toMatchObject({ paddingX: 12, borderWidth: 1, shadow: "small" });
    expect(isStyleProp("Label", "color")).toBe(true);
    expect(isStyleProp("Image", "color")).toBe(false);
    expect(isStyleProp("Canvas", "width")).toBe(false);
  });
});

describe("node classes", () => {
  test("a class gets the props and signals of the classes it extends", () => {
    expect(classChain("Slider")).toEqual(["Node", "Control", "Range", "Slider"]);
    const slider = nodeSpec("Slider");
    expect(slider.props.filter((p) => !isStyleProp("Slider", p.name)).map((p) => p.name)).toEqual([
      "enabled",
      "process",
      "visible",
      "hasFocus",
      "expand",
      "opacity",
      "value",
      "min",
      "max",
      "step",
      "trackHeight",
      "trackRadius",
      "fillColor",
      "trackColor",
      "thumbWidth",
      "thumbHeight",
      "thumbRadius",
      "thumbColor",
      "thumbImage",
      "thumbBorderWidth",
      "thumbBorderColor",
    ]);
    expect(slider.signals.map((s) => s.name)).toEqual([
      "focused",
      "unfocused",
      "hovered",
      "unhovered",
      "changed",
    ]);
  });

  test("a class's own prop replaces an inherited one with the same name", () => {
    const game = nodeSpec("Canvas").props.filter((p) => p.name === "width");
    expect(game).toHaveLength(1);
    expect(game[0]!.kind).toBe("number");
    expect(nodeSpec("Image").props.find((p) => p.name === "width")?.default).toBe("160");
    expect(defaultsOf("Panel").paddingX).toBe(12);
  });

  test("base classes can't be placed", () => {
    expect(Object.keys(NODE_TYPES)).not.toContain("Control");
    expect(Object.keys(NODE_TYPES)).not.toContain("Node2D");
    expect(Object.keys(NODE_TYPES)).toContain("Sprite");
  });

  test("any node fits anywhere that holds children, like Godot", () => {
    const box = createNode("Container", "Box");
    const group = createNode("Group2D", "Main");
    for (const type of ["Container", "Sprite", "Group2D", "Button", "Node", "Timer"] as const)
      expect(canPlace(null, type)).toBe(true);
    expect(canPlace(box, "Sprite")).toBe(true);
    expect(canPlace(group, "Button")).toBe(true);
    expect(canPlace(createNode("Node", "Root"), "Sprite")).toBe(true);
    expect(canPlace(createNode("Label", "Hi"), "Sprite")).toBe(false);
    expect(canPlace(createNode("Timer", "Clock"), "Sprite")).toBe(false);
  });

  test("the root decides what a scene is", () => {
    const tree = (root: SceneNode | null) => ({ root });
    expect(sceneKind(tree(createNode("Container", "Home")))).toBe("ui");
    expect(sceneKind(tree(createNode("Group2D", "Level")))).toBe("2d");
    expect(sceneKind(tree(null))).toBe("ui");
    const hud = createNode("Node", "Game");
    expect(sceneKind(tree(hud))).toBe("ui");
    hud.children = [createNode("Container", "Hud"), createNode("Group2D", "World")];
    expect(sceneKind(tree(hud))).toBe("2d");
  });
});

describe("tree edits", () => {
  test("shiftNode moves a node among its siblings", () => {
    const root = scene();
    const moved = shiftNode(root, root.children[0]!.id, 1);
    expect(moved.children.map((c) => c.name)).toEqual(["B", "A", "C"]);
  });

  test("reparentNode moves a node into another, and never into itself", () => {
    const root = scene();
    const [a, , c] = root.children;
    const moved = reparentNode(root, a!.id, c!.id);
    expect(moved.children.map((n) => n.name)).toEqual(["B", "C"]);
    expect(moved.children[1]!.children.map((n) => n.name)).toEqual(["A"]);
    expect(reparentNode(moved, c!.id, c!.children[0]?.id ?? c!.id)).toBe(moved);
  });

  test("copyNode gives fresh ids and free names, and stays attached to the same scripts", () => {
    const root = scene();
    const b = root.children[1]!;
    attach(b, {
      id: "s",
      name: "B",
      program: { records: [], globals: [], functions: [], scripts: [] },
    });
    const placed = rootOf(oneScene(root));
    const copy = copyNode(placed, placed.children[1]!);
    expect(copy.id).not.toBe(b.id);
    expect(copy.name).toBe("B2");
    expect(copy.scripts).toEqual(["s"]);
  });
});

describe("templates", () => {
  test.each(TEMPLATES.map((t) => [t.id, t] as const))("%s has no problems", (_, template) => {
    const project = template.make();
    for (const { scene, node, script } of allScripts(project))
      expect(check(script.program, sceneInfo(project, scene, node)).diagnostics).toEqual([]);
  });

  test("Empty App is one main file and no scene; Empty Game is one 2D scene", () => {
    const app = TEMPLATES.find((t) => t.id === "empty")!.make();
    expect(app.scenes).toEqual([]);
    expect(app.files?.map((f) => f.name)).toEqual(["main"]);
    expect(mainFile(app)).toBe(app.files![0]);
    const game = TEMPLATES.find((t) => t.id === "empty-game")!.make();
    expect(sceneKind(game.scenes[0])).toBe("2d");
    expect(game.scenes.map((s) => s.name)).toEqual(["Main"]);
    expect(allNodes(game.scenes[0]!.root).map((n) => n.type)).toEqual(["Group2D"]);
  });
});

describe("project files", () => {
  test("a project survives a round trip through a file", () => {
    const project = counter();
    const read = fromFile(toFile(project), "Counter.sprocket").project;
    expect(read.scenes).toEqual(project.scenes);
  });
});

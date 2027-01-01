import { DEFAULT_BUSES } from "../src/project/buses.ts";
import { b, type Program } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { dedupeNames, migrateProject } from "../src/project/migrate.ts";
import {
  allNodes,
  createNode,
  findFile,
  SCHEMA,
  type Project,
  type SceneNode,
} from "../src/project/model.ts";
import type { DraftNode } from "../src/project/scriptFiles.ts";
import { attach, oneScene, rootOf, scriptOn } from "./project.ts";

const pressedScript = (node: string): Program =>
  b.program({
    scripts: [
      {
        id: "s",
        event: { kind: "signal", node, signal: "pressed", params: [] },
        body: [b.setProp(node, "text", b.text("Hi"))],
      },
    ],
  });

const tree = (...children: DraftNode[]): DraftNode => ({
  ...createNode("Container", "App"),
  children,
});

const deduped = (root: DraftNode) => {
  const project = oneScene(root);
  const out = dedupeNames(project, "scene");
  return { project, out, root: rootOf(out) };
};

describe("dedupeNames", () => {
  test("later duplicates get the next free name, anywhere in the tree", () => {
    const inner = { ...createNode("Container", "Row"), children: [createNode("Button", "Button")] };
    const { root } = deduped(
      tree(createNode("Button", "Button"), createNode("Button", "Button2"), inner),
    );
    expect(allNodes(root).map((n) => n.name)).toEqual([
      "App",
      "Button",
      "Button2",
      "Row",
      "Button3",
    ]);
  });

  test("a numbered duplicate counts up from its base name", () => {
    const { root } = deduped(tree(createNode("Label", "Label2"), createNode("Label", "Label2")));
    expect(root.children.map((n) => n.name)).toEqual(["Label2", "Label3"]);
  });

  test("a renamed node's own script follows it; other scripts keep the original", () => {
    const withScript = (node: SceneNode, id: string) =>
      attach({ ...node }, { id, name: node.name, program: pressedScript("Button") });
    const { project, out, root } = deduped(
      tree(
        withScript(createNode("Button", "Button"), "first"),
        withScript(createNode("Button", "Button"), "second"),
      ),
    );
    const [kept, renamed] = root.children;
    expect(scriptOn(out, kept!)).toEqual(findFile(project, "first"));
    expect(scriptOn(out, renamed!).name).toBe("Button2");
    const script = scriptOn(out, renamed!).program.scripts[0]!;
    expect(script.event).toMatchObject({ node: "Button2" });
    expect(script.body[0]).toMatchObject({ kind: "setProp", node: "Button2" });
  });

  test("leaves a project without duplicates alone", () => {
    const { project, out } = deduped(
      tree(createNode("Button", "Button"), createNode("Label", "Label")),
    );
    expect(out).toBe(project);
  });
});

describe("inline scripts", () => {
  // As code builds it: each script inside its node.
  const old = () => {
    const button = createNode("Button", "Go");
    const root = { ...createNode("Container", "Home"), children: [button] } as DraftNode;
    root.scripts = [{ id: "home", name: "Home", program: pressedScript("Go") }];
    root.fields = { home: { speed: 3 } };
    return {
      schema: 1,
      name: "Old",
      scenes: [{ id: "scene", name: "Home", root, settings: {} }],
      settings: {},
    } as unknown as Project;
  };

  test("a script whose id a file already has gets a new one, and its values follow", () => {
    const saved = old();
    saved.files = [{ id: "home", name: "main", program: b.program({}) }];
    const project = migrateProject(saved);
    const root = rootOf(project);
    expect(root.scripts![0]).not.toBe("home");
    expect(root.fields).toEqual({ [root.scripts![0]!]: { speed: 3 } });
    expect(project.files!.map((f) => f.name)).toEqual(["main", "Home"]);
  });
});

describe("pages and scenes", () => {
  test("settings added since a project was saved start at their defaults", () => {
    const project = oneScene(createNode("Group2D", "Main"), "2d");
    project.settings = { width: 640 };
    const migrated = migrateProject(project);
    expect(migrated.settings).toEqual({
      width: 640,
      height: 360,
      stretch: "keep",
      wholeScale: false,
      smoothing: true,
      maxFrameRate: "",
      font: "",
      layers: ["Background", "Default", "Foreground"],
      collisionLayers: ["Default", "Player", "Enemies", "Walls"],
      buses: DEFAULT_BUSES,
    });
  });

  test("migrating twice changes nothing", () => {
    const once = migrateProject(oneScene(tree(createNode("Label", "Hi"))));
    expect(migrateProject(once)).toEqual(once);
  });

  test("a project kept with an earlier schema number opens as it is", () => {
    const now = migrateProject(oneScene(tree(createNode("Label", "Hi"))));
    expect(migrateProject({ ...now, schema: 3 })).toEqual(now);
  });

  test("a class that's gone opens as a plain node, and empty lists aren't kept", () => {
    const node = { ...createNode("Label", "Old"), type: "Gone" } as unknown as SceneNode;
    const opened = migrateProject({ ...oneScene(tree(node)), files: [], folders: [] });
    expect(rootOf(opened).children[0]!.type).toBe("Node");
    expect(opened).not.toHaveProperty("files");
    expect(opened).not.toHaveProperty("folders");
  });

  test("a project opens at the current schema", () => {
    expect(SCHEMA).toBe(1);
    expect(migrateProject(oneScene(tree(createNode("Label", "Hi")))).schema).toBe(SCHEMA);
  });
});

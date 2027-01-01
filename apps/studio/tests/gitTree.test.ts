import { describe, expect, test } from "vite-plus/test";
import { fromFile, toFile } from "../src/project/files.ts";
import {
  fileLabel,
  filesToProject,
  indexFiles,
  isSafePath,
  MANIFEST,
  projectToFiles,
  safeName,
  type TreeFiles,
} from "../src/project/git/tree.ts";
import { migrateProject } from "../src/project/migrate.ts";
import { allNodes, createNode, type Project, type SceneNode } from "../src/project/model.ts";
import { sampleProject } from "../src/project/sample.ts";
import { TEMPLATES } from "../src/project/templates.ts";
import { oneScene, rootOf } from "./project.ts";
import { counter } from "./smallProjects.ts";

const group = (name: string, ...children: SceneNode[]): SceneNode => ({
  ...createNode("Group2D", name),
  id: name,
  children,
});
const game = (...children: SceneNode[]) =>
  migrateProject(oneScene(group("Main", ...children), "2d"));
const names = (project: Project) => allNodes(rootOf(project)).map((n) => n.name);
const changed = (before: TreeFiles, after: TreeFiles) =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((path) => before[path] !== after[path])
    .sort();
const edit = (files: TreeFiles, path: string, change: object): TreeFiles => ({
  ...files,
  [path]: JSON.stringify({ ...JSON.parse(files[path] as string), ...change }),
});

describe("project as repo files", () => {
  test.each(TEMPLATES.map((t) => [t.id, t] as const))("%s round-trips", (_, template) => {
    const project = migrateProject(template.make());
    const files = projectToFiles(project);
    expect(filesToProject(files).project).toEqual(project);
    expect(projectToFiles(filesToProject(files).project)).toEqual(files);
    expect(projectToFiles(project, {}, indexFiles(files))).toEqual(files);
    expect(fromFile(toFile(project), "a.sprocket").project).toEqual(project);
  });

  test("each node is a file in its scene's folder", () => {
    const files = projectToFiles(game(group("Level", group("Player")), group("Score")));
    expect(Object.keys(files).sort()).toEqual([
      "scenes/Main/Level.node.json",
      "scenes/Main/Main.node.json",
      "scenes/Main/Player.node.json",
      "scenes/Main/Score.node.json",
      "scenes/Main/scene.json",
      MANIFEST,
    ]);
    expect(JSON.parse(files["scenes/Main/Player.node.json"] as string)).toMatchObject({
      id: "Player",
      type: "Group2D",
      parent: "Level",
      order: "a0",
    });
  });

  test("the manifest lists nothing that has its own file", () => {
    const manifest = JSON.parse(projectToFiles(sampleProject())[MANIFEST] as string);
    for (const field of ["scenes", "files", "styles", "folders", "assets", "bases"])
      expect(manifest).not.toHaveProperty(field);
  });

  test("a script file is its own file under files/, in its folders", () => {
    const project = TEMPLATES.find((t) => t.id === "empty")!.make();
    const files = projectToFiles(project);
    expect(Object.keys(files)).toContain("files/Scripts/main.blocks.json");
    expect(Object.keys(files)).toContain("files/Scripts/folder.json");
    expect(filesToProject(files).project.files).toEqual(project.files);
  });

  test("a node lists its scripts by id, and each script is stored once", () => {
    const project = migrateProject(counter());
    const files = projectToFiles(project);
    const scripts = Object.keys(files).filter((f) => f.endsWith(".blocks.json"));
    expect(scripts).toEqual(["files/Scripts/Home.blocks.json"]);
    const withScripts = Object.keys(files).filter(
      (f) => f.endsWith(".node.json") && JSON.parse(files[f] as string).scripts?.length,
    );
    expect(withScripts).toHaveLength(1);
    expect(JSON.parse(files[withScripts[0]!] as string).scripts).toEqual([project.files![0]!.id]);
  });

  test("an asset is kept by its name, with what's known about it beside it", () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const project = {
      ...sampleProject(),
      assets: [
        { id: "a1", name: "cat.png", type: "image/png", size: 3 },
        { id: "a2", name: "cat", type: "image/png", size: 3 },
        { id: "a3", name: "photo.jpeg", type: "image/jpeg", size: 3 },
      ],
    };
    const files = projectToFiles(project, { a1: bytes, a2: bytes, a3: bytes });
    expect(Object.keys(files).filter((f) => f.startsWith("assets/"))).toEqual([
      "assets/cat.png.asset.json",
      "assets/cat.png",
      "assets/cat 2.png.asset.json",
      "assets/cat 2.png",
      "assets/photo.jpeg.asset.json",
      "assets/photo.jpeg",
    ]);
    expect(filesToProject(files).assets).toEqual({ a1: bytes, a2: bytes, a3: bytes });
    expect(filesToProject(files).project.assets).toEqual(project.assets);
  });

  test("names are safe on every file system", () => {
    expect(["../../etc", "a/b", "...", "", "CON", "x.", "\ud800"].map(safeName)).toEqual([
      "-..-etc",
      "a-b",
      "untitled",
      "untitled",
      "CON-",
      "x",
      "-",
    ]);
    const project = game(group("a?b"), group("a*b"), group("A-B"));
    expect(filesToProject(projectToFiles(project)).project).toEqual(project);
    project.folders = [
      { id: "f", name: "Player.blocks.json" },
      { id: "g", name: "a?b" },
      { id: "h", name: "a*b" },
    ];
    project.files = [{ ...migrateProject(counter()).files![0]!, name: "Player", folder: "g" }];
    const paths = Object.keys(projectToFiles(project));
    expect(paths.every(isSafePath)).toBe(true);
    expect(paths.some((p) => paths.some((q) => q.startsWith(`${p}/`)))).toBe(false);
    expect(filesToProject(projectToFiles(project)).project).toEqual(project);
  });
});

describe("small changes touch few files", () => {
  const a = group("A");
  const [b, c] = [group("B"), group("C")];
  const before = projectToFiles(game(a, b, c));
  const again = (project: Project) => projectToFiles(project, {}, indexFiles(before));

  test("a new node is one new file", () => {
    expect(changed(before, again(game(a, group("New"), b, c)))).toEqual([
      "scenes/Main/New.node.json",
    ]);
  });
  test("a moved node is one changed file", () => {
    expect(changed(before, again(game(c, a, b)))).toEqual(["scenes/Main/C.node.json"]);
    expect(changed(before, again(game({ ...a, children: [c] }, b)))).toEqual([
      "scenes/Main/C.node.json",
    ]);
  });
  test("a deleted node is one deleted file", () => {
    expect(changed(before, again(game(a, c)))).toEqual(["scenes/Main/B.node.json"]);
  });
  test("moving a node and back leaves nothing changed", () => {
    const moved = again(game(b, a, c));
    const back = projectToFiles(game(a, b, c), {}, indexFiles(before), indexFiles(moved));
    expect(back).toEqual(before);
  });
  test("a file keeps its name while its twin goes, and takes a new name when renamed", () => {
    const twins = projectToFiles(game(group("Hero"), group("hero")));
    expect(Object.keys(twins)).toContain("scenes/Main/hero 2.node.json");
    const left = projectToFiles(game(group("hero")), {}, indexFiles(twins));
    expect(Object.keys(left)).toContain("scenes/Main/hero 2.node.json");
    const level2 = projectToFiles(game({ ...a, name: "Level 2" }));
    const level = projectToFiles(game({ ...a, name: "Level" }), {}, indexFiles(level2));
    expect(Object.keys(level)).toContain("scenes/Main/Level.node.json");
  });
});

describe("files a merge left odd still open", () => {
  const files = projectToFiles(game(group("A", group("B")), group("C")));
  const at = (name: string) => `scenes/Main/${name}.node.json`;
  const open = (tree: TreeFiles) => filesToProject(tree).project;

  test("a node whose parent is gone goes last in the root", () => {
    const { [at("A")]: _, ...rest } = files;
    expect(names(open(rest))).toEqual(["Main", "C", "B"]);
  });
  test("nodes inside each other come out of the loop", () => {
    const looped = edit(edit(files, at("A"), { parent: "B" }), at("B"), { parent: "A" });
    expect(names(open(looped)).sort()).toEqual(["A", "B", "C", "Main"]);
    expect(open(looped)).toEqual(open(looped));
  });
  test("a scene without its root keeps every node", () => {
    const { [at("Main")]: _, ...rest } = files;
    expect(names(open(rest)).sort()).toEqual(["A", "B", "C"]);
  });
  test("two roots become one", () => {
    const two = { ...files, [at("Z")]: JSON.stringify({ ...group("Z"), children: undefined }) };
    expect(names(open(two))).toEqual(["Main", "A", "B", "C", "Z"]);
  });
  test("two nodes with one name or one id stay two", () => {
    const named = names(open(edit(files, at("C"), { name: "B" })));
    expect(named).toHaveLength(4);
    expect(new Set(named).size).toBe(4);
    const copied = open({ ...files, [at("A copy")]: files[at("A")]! });
    const ids = allNodes(rootOf(copied)).map((n) => n.id);
    expect(ids).toEqual(["Main", "A", "B", "A-2", "C"]);
  });
  test("a copied scene folder is a scene of its own", () => {
    const copy = Object.fromEntries(
      Object.entries(files)
        .filter(([path]) => path.startsWith("scenes/Main/"))
        .map(([path, text]) => [path.replace("Main/", "Main copy/"), text]),
    );
    const { scenes } = open({ ...files, ...copy });
    expect(scenes.map((s) => allNodes(s.root).length)).toEqual([4, 4]);
    expect(new Set(scenes.flatMap((s) => allNodes(s.root).map((n) => n.id))).size).toBe(8);
  });
  test("equal or missing order keys sort the same way every time", () => {
    const tied = edit(edit(files, at("A"), { order: "a0" }), at("C"), { order: "a0" });
    const backwards = Object.fromEntries(Object.entries(tied).reverse());
    expect(names(open(tied))).toEqual(["Main", "A", "B", "C"]);
    expect(open(backwards)).toEqual(open(tied));
    expect(names(open(edit(files, at("A"), { order: undefined })))).toEqual([
      "Main",
      "C",
      "A",
      "B",
    ]);
  });
  test("nodes whose scene file is gone show in a scene with that name", () => {
    const { "scenes/Main/scene.json": _, ...rest } = files;
    const { scenes } = open(rest);
    expect(scenes.map((s) => [s.name, allNodes(s.root).length])).toEqual([["Main", 4]]);
  });
  test("folders inside each other come out, and deleted scripts leave their nodes", () => {
    const project = migrateProject(counter());
    project.folders = [
      { id: "x", name: "X", parent: "y" },
      { id: "y", name: "Y", parent: "x" },
    ];
    const tree = projectToFiles(project);
    for (const path of Object.keys(tree)) if (path.endsWith(".blocks.json")) delete tree[path];
    const opened = open(tree);
    expect(opened.folders!.filter((f) => f.parent === undefined)).toHaveLength(1);
    expect(opened.files).toBeUndefined();
    expect(allNodes(rootOf(opened)).flatMap((n) => n.scripts ?? [])).toEqual([]);
  });
  test("only a missing sprocket.json, broken JSON, and a newer format are refused", () => {
    const { [MANIFEST]: _, ...rest } = files;
    expect(() => open(rest)).toThrow("sprocket.json is missing.");
    expect(() => open({ ...files, [at("A")]: "{" })).toThrow(`${at("A")} isn't valid JSON`);
    expect(() => open(edit(files, MANIFEST, { schema: 2 }))).toThrow(/newer Sprocket/);
  });
});

test("Source Control names files by what they are", () => {
  const label = (path: string) => {
    const { name, place } = fileLabel(path);
    return [name, place];
  };
  expect(label("scenes/Main/Player.node.json")).toEqual(["Player", "Main"]);
  expect(label("scenes/Main/scene.json")).toEqual(["Main", "Scenes"]);
  expect(label("files/Scripts/Enemies/Bat.blocks.json")).toEqual(["Bat.ts", "Scripts/Enemies"]);
  expect(label("files/Styles/Big.style.json")).toEqual(["Big.style", "Styles"]);
  expect(label("files/Scripts/Enemies/folder.json")).toEqual(["Enemies", "Scripts"]);
  expect(label("assets/cat.png.asset.json")).toEqual(["cat.png", "Assets"]);
  expect(label("sprocket.json")).toEqual(["Project Settings", ""]);
  expect(label("docs/README.md")).toEqual(["README.md", "docs"]);
});

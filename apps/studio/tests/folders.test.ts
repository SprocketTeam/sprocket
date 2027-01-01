import { describe, expect, test } from "vite-plus/test";
import { fromFile, toFile } from "../src/project/files.ts";
import {
  byName,
  canDrop,
  childFolders,
  fileRows,
  folderNameProblem,
  freeFolderName,
  moveItem,
  placeOf,
  removeFolder,
  sceneMoveTarget,
} from "../src/project/folders.ts";
import { projectToFiles, filesToProject } from "../src/project/git/tree.ts";
import { createNode, emptyProgram, type Asset, type Project } from "../src/project/model.ts";
import { oneScene } from "./project.ts";

const image = (id: string, folder?: string): Asset => ({
  id,
  name: `${id}.png`,
  type: "image/png",
  size: 1,
  ...(folder && { folder }),
});

function project(): Project {
  const base = oneScene(createNode("Panel", "Main"));
  return {
    ...base,
    folders: [
      { id: "art", name: "Art" },
      { id: "cats", name: "Cats", parent: "art" },
      { id: "sounds", name: "Sounds" },
    ],
    assets: [image("a"), image("b", "art"), image("c", "cats")],
  };
}

const ids = (list: { id: string }[]) => list.map((x) => x.id);

describe("folders", () => {
  test("a scene moves past the next scene in its own folder in Assets", () => {
    const base = project();
    const scene = base.scenes[0]!;
    const p: Project = {
      ...base,
      scenes: [
        { ...scene, id: "s1", folder: "art" },
        { ...scene, id: "s2" },
        { ...scene, id: "s3", folder: "art" },
        { ...scene, id: "s4", folder: "gone" },
      ],
    };
    expect(sceneMoveTarget(p, "s1", 1, true)).toBe(2);
    expect(sceneMoveTarget(p, "s3", -1, true)).toBe(0);
    expect(sceneMoveTarget(p, "s1", -1, true)).toBe(-1);
    expect(sceneMoveTarget(p, "s2", 1, true)).toBe(3);
    expect(sceneMoveTarget(p, "s1", 1, false)).toBe(1);
    expect(sceneMoveTarget(p, "s4", 1, false)).toBe(-1);
  });

  test("children and a missing folder counting as the top level", () => {
    const p = project();
    expect(ids(childFolders(p, undefined))).toEqual(["art", "sounds"]);
    expect(ids(childFolders(p, "art"))).toEqual(["cats"]);
    expect(placeOf(p, "gone")).toBeUndefined();
    expect(placeOf(p, "cats")).toBe("cats");
  });

  test("names are unique among siblings", () => {
    const p = project();
    expect(folderNameProblem(p, undefined, undefined, "Art")).toMatch(/already/);
    expect(folderNameProblem(p, undefined, "art", "Art")).toBeUndefined();
    expect(folderNameProblem(p, "art", undefined, "Art")).toBeUndefined();
    expect(folderNameProblem(p, undefined, undefined, " ")).toBe("Enter a name.");
    expect(folderNameProblem(p, undefined, undefined, "a/b")).toMatch(/can't have/);
    expect(freeFolderName(p, undefined, "Art")).toBe("Art 2");
    expect(freeFolderName(p, undefined)).toBe("New Folder");
  });

  test("moving an asset into a folder, out to the top level, and beside another", () => {
    let p = moveItem(project(), "a", { folder: "cats" });
    expect(p.assets!.find((a) => a.id === "a")!.folder).toBe("cats");
    expect(ids(p.assets!)).toEqual(["b", "c", "a"]);
    p = moveItem(p, "a", { folder: undefined, beside: { id: "b", after: false } });
    expect(p.assets!.find((a) => a.id === "a")).not.toHaveProperty("folder");
    expect(ids(p.assets!)).toEqual(["a", "b", "c"]);
    p = moveItem(p, "a", { folder: "art", beside: { id: "c", after: true } });
    expect(ids(p.assets!)).toEqual(["b", "c", "a"]);
  });

  test("a folder can't go inside itself or a folder inside it", () => {
    const p = project();
    expect(canDrop(p, "art", { folder: "art" })).toBe(false);
    expect(canDrop(p, "art", { folder: "cats" })).toBe(false);
    expect(canDrop(p, "cats", { folder: undefined })).toBe(true);
    expect(canDrop(p, "a", { folder: "nowhere" })).toBe(false);
    expect(canDrop(p, "a", { folder: undefined, beside: { id: "art", after: false } })).toBe(false);
    expect(moveItem(p, "art", { folder: "cats" })).toBe(p);
    const moved = moveItem(p, "sounds", { folder: "art" });
    expect(moved.folders!.find((f) => f.id === "sounds")!.parent).toBe("art");
  });

  test("scenes move into folders too", () => {
    const p = project();
    const id = p.scenes[0]!.id;
    expect(moveItem(p, id, { folder: "art" }).scenes[0]!.folder).toBe("art");
  });

  test("files and assets move into a scene, show in it, and keep their place in the project's files", () => {
    const p = project();
    const id = p.scenes[0]!.id;
    expect(canDrop(p, "art", { folder: id })).toBe(false);
    expect(canDrop(p, id, { folder: id })).toBe(false);
    const moved = moveItem(p, "a", { folder: id });
    const row = fileRows(moved, new Set([id])).find((r) => r.id === "a");
    expect(row).toMatchObject({ parent: id, depth: 1 });
    const back = filesToProject(projectToFiles(moved)).project;
    expect(back.assets!.find((a) => a.id === "a")!.folder).toBe(id);
  });

  test("deleting a folder moves what was in it up a level", () => {
    const p = removeFolder(project(), "art");
    expect(ids(p.folders!)).toEqual(["cats", "sounds"]);
    expect(p.folders!.find((f) => f.id === "cats")).not.toHaveProperty("parent");
    expect(p.assets!.find((a) => a.id === "b")).not.toHaveProperty("folder");
    expect(p.assets!.find((a) => a.id === "c")!.folder).toBe("cats");
    const inner = removeFolder(project(), "cats");
    expect(inner.assets!.find((a) => a.id === "c")!.folder).toBe("art");
  });

  test("folders survive a .sprocket file and a git tree", () => {
    const p = moveItem(project(), project().scenes[0]!.id, { folder: "sounds" });
    const back = fromFile(toFile(p, {}), "Test.sprocket");
    expect(back.project.folders).toEqual(p.folders);
    expect(back.project.scenes[0]!.folder).toBe("sounds");
    const tree = filesToProject(projectToFiles(p)).project;
    expect(tree.folders).toEqual(p.folders);
    expect(tree.assets).toEqual(p.assets);
    expect(tree.scenes[0]!.folder).toBe("sounds");
  });

  test("script files move into folders and out of a deleted one", () => {
    const p: Project = {
      ...project(),
      files: [{ id: "f1", name: "main", program: emptyProgram() }],
    };
    const moved = moveItem(p, "f1", { folder: "cats" });
    expect(moved.files![0]!.folder).toBe("cats");
    expect(removeFolder(moved, "cats").files![0]!.folder).toBe("art");
  });

  test("the files tree lists folders first, then everything else by name, opening only open folders", () => {
    const p: Project = {
      ...project(),
      files: [
        { id: "f1", name: "main", program: emptyProgram() },
        { id: "f2", name: "tools", program: emptyProgram(), folder: "art" },
      ],
    };
    const shown = (open: string[]) =>
      fileRows(p, new Set(open)).map((r) => `${"  ".repeat(r.depth)}${r.kind}:${r.id}`);
    expect(shown([])).toEqual(["folder:art", "folder:sounds", "image:a", "scene:scene", "file:f1"]);
    expect(shown(["art", "cats"])).toEqual([
      "folder:art",
      "  folder:cats",
      "    image:c",
      "  image:b",
      "  file:f2",
      "folder:sounds",
      "image:a",
      "scene:scene",
      "file:f1",
    ]);
  });

  test("subscenes nest under their scene after a muted root row, in project order", () => {
    const base = project();
    const scene = base.scenes[0]!;
    const p: Project = {
      ...base,
      scenes: [
        scene,
        { ...scene, id: "b", name: "Zed", parent: "scene" },
        { ...scene, id: "a", name: "Alpha", parent: "scene" },
      ],
    };
    const shown = (open: string[]) =>
      fileRows(p, new Set(open)).map((r) => `${"  ".repeat(r.depth)}${r.kind}:${r.id}`);
    expect(shown([])).toEqual(["folder:art", "folder:sounds", "image:a", "scene:scene"]);
    expect(shown(["scene"]).slice(3)).toEqual([
      "scene:scene",
      "  sceneRoot:root:scene",
      "  scene:b",
      "  scene:a",
    ]);
  });

  test("hidden files add bases/ after the folders and sprocket.json last", () => {
    const p: Project = {
      ...project(),
      bases: [
        {
          id: "b",
          type: "Sprite",
          name: "Sprite",
          props: {},
          children: [],
          scripts: [{ id: "s1", name: "spin", program: emptyProgram() }],
        },
      ],
    };
    const shown = (open: string[]) =>
      fileRows(p, new Set(open), true).map((r) => `${"  ".repeat(r.depth)}${r.kind}:${r.id}`);
    expect(shown([])).toEqual([
      "folder:art",
      "folder:sounds",
      "bases:hidden:bases",
      "builtIn:built-in-question",
      "image:a",
      "scene:scene",
      "manifest:hidden:sprocket.json",
    ]);
    expect(shown(["hidden:bases", "hidden:base:Sprite"]).slice(2, 5)).toEqual([
      "bases:hidden:bases",
      "  base:hidden:base:Sprite",
      "    baseScript:s1",
    ]);
  });

  test("names sort without case and with numbers in counting order", () => {
    const names = ["level 10", "Level 2", "apple", "Banana"];
    expect(names.sort(byName((n) => n))).toEqual(["apple", "Banana", "Level 2", "level 10"]);
  });
});

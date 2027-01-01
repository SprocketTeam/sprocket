import { b } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { attach, lifted } from "./project.ts";
import { fileRows } from "../src/project/folders.ts";
import { fromFile, toFile } from "../src/project/files.ts";
import { filesToProject, projectToFiles } from "../src/project/git/tree.ts";
import { expandTree } from "../src/project/instances.ts";
import {
  createNode,
  defaultsFor,
  findNode,
  findScene,
  isMainScene,
  isPrefab,
  mainScene,
  sceneInfo,
  SCENE_SETTINGS,
  prefabsFolder,
  prefabsOf,
  type Project,
  type SceneNode,
} from "../src/project/model.ts";
import { migrateProject } from "../src/project/migrate.ts";
import { store } from "../src/project/store.ts";

let workspaces = 0;

// A Level holding a Player (with a script and a child) and a Star scene.
function game(): Project {
  const player = createNode("Sprite", "Player");
  player.props = { ...player.props, x: 120, y: 80 };
  player.children = [createNode("Shape2D", "Shadow")];
  attach(player, { id: "player-script", name: "Player", program: b.program({ scripts: [] }) });
  const level = createNode("Group2D", "Level");
  level.children = [player];
  const scene = (id: string, root: SceneNode) => ({
    id,
    name: root.name,
    root,
    settings: defaultsFor(SCENE_SETTINGS["2d"]),
  });
  return lifted({
    name: "Game",
    scenes: [scene("level", level), scene("star", createNode("Sprite", "Star"))],
    main: "level",
    settings: {},
  });
}

function fresh(make = game) {
  store.openWorkspace(`prefab-test-${++workspaces}`, make);
  return store.state.project;
}

const inTemplates = (project: Project, id: string) => isPrefab(project, findScene(project, id)!);

// The star moved into a top-level Templates folder.
function withStar(): Project {
  const project = game();
  project.folders = [{ id: "t", name: "Prefabs" }];
  project.scenes[1]!.folder = "t";
  return project;
}

describe("prefabs", () => {
  test("making a scene a prefab moves it into Templates and back, each a Timeline step", () => {
    fresh();
    const before = store.state.timeline.length;
    expect(store.setPrefab("star", true)).toBeUndefined();
    const project = store.state.project;
    expect(findScene(project, "star")!.folder).toBe(prefabsFolder(project)!.id);
    expect(inTemplates(project, "star")).toBe(true);
    store.setPrefab("star", false);
    expect("folder" in findScene(store.state.project, "star")!).toBe(false);
    expect(store.state.timeline.length).toBe(before + 2);
  });

  test("a scene in a folder inside Templates is a prefab too", () => {
    const project = withStar();
    project.folders!.push({ id: "enemies", name: "Enemies", parent: "t" });
    project.scenes[1]!.folder = "enemies";
    expect(inTemplates(project, "star")).toBe(true);
    expect(prefabsOf(project).map((s) => s.id)).toEqual(["star"]);
  });

  test("the main scene can't be a prefab, and a prefab can't be main", () => {
    fresh();
    expect(store.setPrefab("level", true)).toMatch(/main scene/);
    expect(inTemplates(store.state.project, "level")).toBe(false);
    store.setPrefab("star", true);
    store.setMainScene("star");
    expect(isMainScene(store.state.project, "level")).toBe(true);
  });

  test("with no main set, the first scene that isn't a prefab is main", () => {
    const project = withStar();
    project.main = undefined;
    project.scenes.reverse();
    expect(mainScene(project)!.id).toBe("level");
  });

  test("prefabs aren't scenes to go to, but they're offered to spawn", () => {
    const project = withStar();
    const info = sceneInfo(project, project.scenes[0]);
    expect(info.scenes).toEqual(["Level"]);
    expect(info.prefabs).toEqual(["Star"]);
  });

  test("Save as Template moves the node into a new prefab and places it where it was", () => {
    fresh();
    const player = store.state.project.scenes[0]!.root!.children[0]!;
    const prefabId = store.saveAsPrefab(player.id)!;
    const project = store.state.project;
    const prefab = findScene(project, prefabId)!;
    expect(prefab.name).toBe("Player");
    expect(prefab.folder).toBe(prefabsFolder(project)!.id);
    expect(prefab.root!.id).toBe(player.id);
    expect(prefab.root!.scripts).toEqual(["player-script"]);
    expect(prefab.root!.children.map((c) => c.name)).toEqual(["Shadow"]);
    const placed = project.scenes[0]!.root!.children[0]!;
    expect(placed).toMatchObject({ name: "Player", instance: prefabId, children: [] });
    expect(placed.props).toMatchObject({ x: 120, y: 80 });
    expect(store.state.selectedId).toBe(placed.id);
    const expanded = expandTree(project, project.scenes[0]!.root).root!;
    expect(findNode(expanded, `${placed.id}/${player.children[0]!.id}`)?.name).toBe("Shadow");
  });

  test("Save as Template leaves roots and placed scenes alone", () => {
    fresh();
    expect(store.saveAsPrefab(store.state.project.scenes[0]!.root!.id)).toBeUndefined();
    const placed = store.placeScene("star")!;
    expect(store.saveAsPrefab(placed)).toBeUndefined();
  });

  test("a node added from the Backpack is a fresh copy in one Templates folder", () => {
    fresh();
    const tree = createNode("Sprite", "Coin");
    const id = store.addPrefab(tree)!;
    const added = findScene(store.state.project, id)!;
    expect(added.name).toBe("Coin");
    expect(added.root!.id).not.toBe(tree.id);
    expect(store.addPrefab(tree, "Coin")).not.toBe(id);
    const project = store.state.project;
    expect(prefabsOf(project).map((s) => s.name)).toEqual(["Coin", "Coin2"]);
    expect(project.folders!.filter((f) => f.name === "Prefabs")).toHaveLength(1);
  });

  test("the Files tree lists prefabs in their folder", () => {
    const project = withStar();
    expect(fileRows(project, new Set()).map((r) => r.id)).toEqual(["t", "level", "player-script"]);
    expect(fileRows(project, new Set(["t"])).map((r) => [r.id, r.depth])).toEqual([
      ["t", 0],
      ["star", 1],
      ["level", 0],
      ["player-script", 0],
    ]);
  });

  test("prefabs are kept in .sprocket files and git trees", () => {
    const project = migrateProject(withStar());
    expect(isPrefab(fromFile(toFile(project), "Game.sprocket").project, project.scenes[1]!)).toBe(
      true,
    );
    expect(filesToProject(projectToFiles(project)).project).toEqual(project);
  });
});

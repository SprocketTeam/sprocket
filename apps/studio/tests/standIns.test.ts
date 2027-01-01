import { describe, expect, test } from "vite-plus/test";
import { b } from "@sprocket/lang";
import { emptyProject } from "../src/project/emptyProject.ts";
import { sampleProject } from "../src/project/sample.ts";
import { store } from "../src/project/store.ts";

let workspaces = 0;

function fresh() {
  store.openWorkspace(`stand-in-test-${++workspaces}`, sampleProject);
}

describe("scripts on no scene node", () => {
  test("opening a base's script keeps the scene and selects the base", () => {
    fresh();
    const sceneId = store.state.sceneId;
    const id = store.addBaseScript("Button")!;
    store.setActiveScript(id);
    expect(store.state.selectedId).toBe("base:Button");
    expect(store.state.sceneId).toBe(sceneId);
    expect(store.state.activeScript).toBe(id);
  });

  test("a script file is added, made main, and deleted with its main", () => {
    fresh();
    const id = store.addFile()!;
    store.setActiveScript(id);
    expect(store.state.selectedId).toBe(`file:${id}`);
    store.setMainFile(id);
    expect(store.state.project.main).toBe(id);
    store.deleteScript(id);
    expect(store.state.project.files?.some((f) => f.id === id)).toBe(false);
    expect(store.state.project.main).toBeUndefined();
  });

  test("adding the first scene to a sandbox project keeps its main file", () => {
    store.openWorkspace(`stand-in-test-${++workspaces}`, () => ({
      name: "Sandbox",
      type: "app",
      scenes: [],
      files: [{ id: "main", name: "main", program: b.program({}) }],
      main: "main",
      settings: {},
    }));
    store.makeProject();
    expect(store.state.project.scenes).toHaveLength(1);
    expect(store.state.project.main).toBe("main");
  });

  test("the first scene becomes main when no file is", () => {
    store.openWorkspace(`stand-in-test-${++workspaces}`, emptyProject);
    store.makeProject();
    expect(store.state.project.main).toBe(store.state.project.scenes[0]!.id);
  });
});

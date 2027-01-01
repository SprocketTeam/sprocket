import { describe, expect, test } from "vite-plus/test";
import { sampleProject } from "../src/project/sample.ts";
import { editedScene, shownSceneId, store } from "../src/project/store.ts";

let workspaces = 0;

function fresh() {
  store.openWorkspace(`shown-scene-test-${++workspaces}`, sampleProject);
  const first = store.state.sceneId;
  const second = store.addScene("Second");
  store.editScene(first);
  return { first, second };
}

const app = (scene: string | null) => store.setApp({}, [], null, scene);

describe("the shown scene", () => {
  test("is the edited scene while stopped", () => {
    const { first } = fresh();
    expect(shownSceneId(store.state)).toBe(first);
  });

  test("follows the playing scene and returns to the edited one on stop", () => {
    const { first, second } = fresh();
    store.setRunning(true);
    app(first);
    expect(shownSceneId(store.state)).toBe(first);
    app(second);
    expect(shownSceneId(store.state)).toBe(second);
    expect(editedScene(store.state)?.id).toBe(second);
    expect(store.state.sceneId).toBe(first);
    store.setRunning(false);
    expect(shownSceneId(store.state)).toBe(first);
    expect(editedScene(store.state)?.id).toBe(first);
  });

  test("clears a selection that points into the old scene", () => {
    const { first, second } = fresh();
    store.setRunning(true);
    app(first);
    const old = store.state.project.scenes.find((s) => s.id === first)!.root!;
    store.select(old.id);
    expect(store.state.selectedId).toBe(old.id);
    app(second);
    const root = store.state.project.scenes.find((s) => s.id === second)!.root;
    expect(store.state.selectedId).toBe(root?.id ?? "");
    store.setRunning(false);
    expect(store.state.selectedId).not.toBe(old.id);
  });

  test("selecting a live node in the playing scene keeps the edited scene", () => {
    const { first, second } = fresh();
    store.setRunning(true);
    app(second);
    const root = store.state.project.scenes.find((s) => s.id === second)!.root;
    if (root) store.select(root.id);
    store.setRunning(false);
    expect(store.state.sceneId).toBe(first);
  });

  test("a deliberate pick during play stays until the game changes scene", () => {
    const { first, second } = fresh();
    store.setRunning(true);
    app(first);
    store.editScene(second);
    expect(shownSceneId(store.state)).toBe(second);
    app(second);
    app(first);
    expect(shownSceneId(store.state)).toBe(first);
    store.editScene(second);
    store.setRunning(false);
    expect(shownSceneId(store.state)).toBe(second);
  });

  test("opening the scene that was edited before Run shows it while playing", () => {
    const { first, second } = fresh();
    store.setRunning(true);
    app(second);
    expect(shownSceneId(store.state)).toBe(second);
    store.editScene(first);
    expect(shownSceneId(store.state)).toBe(first);
    expect(store.state.followPlay).toBe(false);
  });

  test("opening the playing scene again follows play", () => {
    const { first, second } = fresh();
    store.setRunning(true);
    app(first);
    store.editScene(second);
    store.editScene(first);
    expect(store.state.followPlay).toBe(true);
    app(second);
    expect(shownSceneId(store.state)).toBe(second);
  });
});

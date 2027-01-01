// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { followIntent } from "../src/editor/scene/editIntent.ts";
import { resetView, switchView, viewMode, viewsSplit } from "../src/editor/scene/viewMode.ts";
import { createNode, type SceneNode } from "../src/project/model.ts";
import { store } from "../src/project/store.ts";
import { oneScene, rootOf } from "./project.ts";

vi.hoisted(() => {
  window.matchMedia ??= () => new EventTarget() as MediaQueryList;
});

const group = (name: string, ...children: SceneNode[]) => ({
  ...createNode("Group2D", name),
  children,
});

let stop = () => {};
beforeEach(() => {
  store.loadFromFile(
    oneScene(group("Main", createNode("Sprite", "Hero"), createNode("Sprite", "Star")), "2d"),
    "Test",
  );
  resetView();
  stop = followIntent();
});
afterEach(() => {
  stop();
  store.setRunning(false);
  viewsSplit.set(false);
});

const hero = () => rootOf(store.state.project).children[0]!.id;

test("picking a node edits, and letting it go shows the published screen", () => {
  store.select(hero());
  expect(viewMode.get()).toBe("edit");
  store.deselect();
  expect(viewMode.get()).toBe("play");
});

test("the root counts too, though it's selected from the start", () => {
  store.select(rootOf(store.state.project).id);
  expect(viewMode.get()).toBe("edit");
});

test("a game that plays keeps the view", () => {
  store.setRunning(true);
  store.select(hero());
  expect(viewMode.get()).toBe("play");
});

test("the Edit button keeps editing on with nothing picked", () => {
  switchView();
  store.select(hero());
  store.deselect();
  expect(viewMode.get()).toBe("edit");
  switchView();
  expect(viewMode.get()).toBe("play");
});

test("another project in its place doesn't start editing", () => {
  const other = oneScene(group("Other", createNode("Sprite", "New")), "2d");
  other.scenes[0]!.id = "other";
  store.restoreProject(other, "Restored");
  expect(viewMode.get()).toBe("play");
});

test("split into two tabs, picking changes neither", () => {
  viewsSplit.set(true);
  store.select(hero());
  expect(viewMode.get()).toBe("play");
});

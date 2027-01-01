// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { PickNodeLayer } from "../src/editor/scene/PickNodeLayer.tsx";
import { pickedNode, pickingNode } from "../src/editor/scene/pickNode.ts";
import { sampleProject } from "../src/project/sample.ts";
import { store } from "../src/project/store.ts";

vi.hoisted(() => {
  const list = { matches: false, addEventListener() {}, removeEventListener() {} };
  Object.assign(globalThis, { matchMedia: () => list, IS_REACT_ACT_ENVIRONMENT: true });
});

let nodeId = "";
let box: HTMLElement;
let stage: HTMLElement;
let close = () => {};
const pressed = vi.fn();

beforeEach(() => {
  store.openWorkspace(`pick-node-${Math.random()}`, sampleProject);
  store.addNode(null, "Group2D");
  nodeId = store.state.selectedId;
  store.deselect();
  stage = document.createElement("div");
  stage.innerHTML = `<button data-node="${nodeId}" data-name="Ball"></button>`;
  stage.addEventListener("click", pressed);
  document.elementsFromPoint = () => [stage.firstElementChild!, stage];
  box = document.createElement("div");
  document.body.append(stage, box);
  const root = createRoot(box);
  pickingNode.set(true);
  act(() => root.render(createElement(PickNodeLayer, { stage: { current: stage } })));
  close = () => act(() => root.unmount());
});
afterEach(() => {
  close();
  stage.remove();
  box.remove();
  pressed.mockClear();
});

test("a click selects the node and the game never gets it", () => {
  act(() => (box.firstElementChild as HTMLElement).click());
  expect(store.state.selectedId).toBe(nodeId);
  expect(pickedNode.get()?.id).toBe(nodeId);
  expect(pickingNode.get()).toBe(false);
  expect(pressed).not.toHaveBeenCalled();
});

test("Escape stops picking, and the game doesn't hear it", () => {
  const heard = vi.fn();
  stage.addEventListener("keydown", heard);
  stage.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(pickingNode.get()).toBe(false);
  expect(heard).not.toHaveBeenCalled();
});

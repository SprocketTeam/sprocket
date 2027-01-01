import { expect, test } from "vite-plus/test";
import { sampleProject } from "../src/project/sample.ts";
import { editedScene, store } from "../src/project/store.ts";
import { sceneRows } from "../src/project/session.ts";
import { changePropsOn } from "../src/editor/scene/changeProps.ts";
import { locateNode } from "../src/project/model.ts";
import {
  currentSelection,
  moversWith,
  nodeSelection,
  selectAllNodes,
  toggleNode,
} from "../src/editor/scene/nodeSelection.ts";

test("select all picks every node of the scene and keeps the selected one leading", () => {
  store.openWorkspace("node-selection-test", sampleProject);
  const root = editedScene(store.state)!.root!;
  const ids = sceneRows(root, []).map((r) => r.node.id);
  const lead = ids.at(-1)!;
  store.select(lead);
  selectAllNodes(root);
  const sel = currentSelection(nodeSelection.get(), store.state.selectedId);
  expect([...sel.ids]).toEqual(ids);
  expect(sel.lead).toBe(lead);
  expect(store.state.selectedId).toBe(lead);
  store.select(root.id);
  store.deselect();
  expect(currentSelection(nodeSelection.get(), store.state.selectedId).ids.size).toBe(0);
});

test("shift-click adds a node and takes it out again", () => {
  store.openWorkspace("node-toggle-test", sampleProject);
  const [a, b] = sceneRows(editedScene(store.state)!.root!, []).map((r) => r.node.id);
  const now = () => currentSelection(nodeSelection.get(), store.state.selectedId);
  store.select(a!);
  toggleNode(now(), b!);
  expect([...now().ids]).toEqual([a, b]);
  expect(store.state.selectedId).toBe(b);
  // Pressing a picked node selects it before the click takes it out.
  const before = now();
  store.select(a!);
  toggleNode(before, a!);
  expect([...now().ids]).toEqual([b]);
  expect(store.state.selectedId).toBe(b);
  toggleNode(now(), b!);
  expect(store.state.selectedId).toBe("");
});

test("picked nodes move together, and one inside a picked node is carried by it", () => {
  store.openWorkspace("node-move-test", sampleProject);
  const root = editedScene(store.state)!.root!.id;
  const [a, b, timer] = (["Sprite", "Text2D", "Timer"] as const).map((t) =>
    store.addNode(root, t)!,
  );
  const inside = store.addNode(a!, "Sprite")!;
  store.select(a!);
  const now = () => currentSelection(nodeSelection.get(), store.state.selectedId);
  for (const id of [b!, timer!, inside]) toggleNode(now(), id);
  expect(moversWith(inside)).toEqual([a, b]);
  store.select(b!);
  expect(moversWith(b!)).toEqual([b]);
  // A node that isn't picked moves alone.
  expect(moversWith(a!)).toEqual([a]);

  const at = (id: string) => locateNode(store.state.project, id)!.node.props.x;
  const before = [at(a!), at(b!)];
  changePropsOn(new Map([a!, b!].map((id) => [id, { x: 77 }])));
  expect([at(a!), at(b!)]).toEqual([77, 77]);
  for (const entry of store.history.takeUndo())
    if (entry.kind === "project") store.applyHistory(entry, "undo");
  expect([at(a!), at(b!)]).toEqual(before);
});

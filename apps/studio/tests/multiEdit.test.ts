import { expect, test } from "vite-plus/test";
import { locateNode } from "../src/project/model.ts";
import { sampleProject } from "../src/project/sample.ts";
import { editedScene, store } from "../src/project/store.ts";
import { dragging, sharedProps, targetFor } from "../src/editor/panels/inspector/multiEdit.ts";

let workspaces = 0;

function pick(...types: ("Sprite" | "Text2D" | "Timer")[]) {
  store.openWorkspace(`multi-edit-test-${++workspaces}`, sampleProject);
  const root = editedScene(store.state)!.root!.id;
  const ids = types.map((type) => store.addNode(root, type)!);
  const nodes = () => ids.map((id) => locateNode(store.state.project, id)!.node);
  return {
    ids,
    nodes,
    target: () => targetFor(store.state.project, undefined, nodes(), dragging.get()),
    values: (name: string) => nodes().map((n) => n.props[name]),
    names: () => {
      const { classes, modifiers } = sharedProps(store.state.project, undefined, nodes());
      return [...classes, ...modifiers].flatMap((g) => g.props.map((p) => p.name));
    },
  };
}

test("2D nodes share position, and every node shares process", () => {
  const names = pick("Sprite", "Text2D").names();
  expect(names).toEqual(expect.arrayContaining(["process", "x", "y"]));
  expect(names).not.toContain("text");
  const mixed = pick("Sprite", "Timer").names();
  expect(mixed).toContain("process");
  expect(mixed).not.toContain("x");
});

test("setting a prop sets it on every node, as one undo step", () => {
  const p = pick("Sprite", "Text2D");
  store.setProp(p.ids[0]!, "x", 10);
  store.setProp(p.ids[1]!, "x", 50);
  expect(p.target().many!.mixed("x")).toBe(true);
  p.target().set({ x: 7 });
  p.target().set({ x: 70 });
  expect(p.values("x")).toEqual([70, 70]);
  expect(p.target().many!.mixed("x")).toBe(false);
  for (const entry of store.history.takeUndo())
    if (entry.kind === "project") store.applyHistory(entry, "undo");
  expect(p.values("x")).toEqual([10, 50]);
});

test("a drag keeps the nodes apart, stays in range, and goes back on Escape", () => {
  const p = pick("Sprite", "Text2D");
  store.setProps(p.ids[0]!, { x: 10, opacity: 0.2 });
  store.setProps(p.ids[1]!, { x: 50, opacity: 0.9 });
  p.target().many!.shift({ x: 15 });
  p.target().many!.shift({ x: 20 });
  expect(p.values("x")).toEqual([20, 60]);
  const back = p.target().many!.save(["opacity"]);
  p.target().many!.shift({ opacity: 0.6 });
  expect(p.values("opacity")).toEqual([0.6, 1]);
  back();
  expect(p.values("opacity")).toEqual([0.2, 0.9]);
});

test("a drag says how far it has gone, not where it is", () => {
  dragging.set(null);
  const p = pick("Sprite", "Text2D");
  store.setProps(p.ids[0]!, { x: 10, y: 5 });
  store.setProps(p.ids[1]!, { x: 50, y: 8 });
  expect(p.target().many!.moved("x")).toBeUndefined();
  p.target().many!.shift({ x: 15, y: 4 });
  p.target().many!.shift({ x: 22, y: -1 });
  expect(p.target().many!.moved("x")).toBe("+12");
  expect(p.target().many!.moved("y")).toBe("-6");
  dragging.set(null);
  expect(p.target().many!.moved("x")).toBeUndefined();
});

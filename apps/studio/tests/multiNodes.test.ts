import { describe, expect, test } from "vite-plus/test";
import { sampleProject } from "../src/project/sample.ts";
import { store } from "../src/project/store.ts";

let workspaces = 0;

function fresh() {
  store.openWorkspace(`multi-nodes-test-${++workspaces}`, sampleProject);
  const root = store.state.project.scenes[0]!.root!;
  store.addNode(null, "Button", root.id);
  store.addNode(null, "Button", root.id);
  store.addNode(null, "Button", root.id);
  return store.state.project.scenes[0]!.root!.children.map((c) => c.id);
}

const kids = () => store.state.project.scenes[0]!.root!.children;

describe("Several nodes at once", () => {
  test("delete as one undoable step", () => {
    const ids = fresh();
    const before = kids().length;
    const steps = store.history.size.undo;
    store.deleteNodes(ids.slice(-2));
    expect(kids().length).toBe(before - 2);
    expect(store.history.size.undo).toBe(steps + 1);
  });

  test("duplicate each, one step", () => {
    const ids = fresh();
    const before = kids().length;
    const steps = store.history.size.undo;
    const copies = store.duplicateNodes(ids.slice(-2));
    expect(copies).toHaveLength(2);
    expect(kids().length).toBe(before + 2);
    expect(store.history.size.undo).toBe(steps + 1);
  });

  test("copy and paste puts copies inside the target with new names, one step", () => {
    const ids = fresh();
    const root = store.state.project.scenes[0]!.root!;
    store.addNode(root.id, "Container");
    const box = kids().find((c) => c.type === "Container")!;
    store.copyNodes(ids.slice(-2));
    const steps = store.history.size.undo;
    const pasted = store.pasteNodes(box.id);
    expect(pasted).toHaveLength(2);
    expect(store.history.size.undo).toBe(steps + 1);
    const inside = kids().find((c) => c.id === box.id)!.children;
    expect(inside.map((c) => c.id)).toEqual(pasted);
    const names = new Set(store.state.project.scenes[0]!.root!.children.map((c) => c.name));
    for (const c of inside) expect(names.has(c.name)).toBe(false);
  });

  test("pasting on a node that can't hold children puts the copy after it", () => {
    const ids = fresh();
    store.copyNodes([ids[0]!]);
    const [pasted] = store.pasteNodes(ids.at(-1));
    const order = kids().map((c) => c.id);
    expect(order.indexOf(pasted!)).toBe(order.indexOf(ids.at(-1)!) + 1);
  });

  test("cut removes the nodes, and they paste back", () => {
    const ids = fresh();
    const before = kids().length;
    store.cutNodes(ids.slice(-2));
    expect(kids().length).toBe(before - 2);
    store.pasteNodes(store.state.project.scenes[0]!.root!.id);
    expect(kids().length).toBe(before);
  });
});

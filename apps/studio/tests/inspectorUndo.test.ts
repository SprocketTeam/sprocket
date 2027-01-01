import { describe, expect, test } from "vite-plus/test";
import { formatPoint, parsePoints } from "../src/project/collider.ts";
import { locateNode } from "../src/project/model.ts";
import { sampleProject } from "../src/project/sample.ts";
import { store } from "../src/project/store.ts";
import { coord, tidy } from "../src/editor/scene/viewMath.ts";

let workspaces = 0;

function fresh() {
  store.openWorkspace(`inspector-undo-test-${++workspaces}`, sampleProject);
  return store.state.project.scenes[0]!.root!.id;
}

function step(direction: "undo" | "redo") {
  const batch = direction === "undo" ? store.history.takeUndo() : store.history.takeRedo();
  for (const entry of batch) if (entry.kind === "project") store.applyHistory(entry, direction);
}

const prop = (id: string, name: string) => locateNode(store.state.project, id)!.node.props[name];

describe("decimals", () => {
  test("tidy keeps two decimals", () => {
    expect(tidy(13.333333333)).toBe(13.33);
    expect(tidy(0.1 + 0.2)).toBe(0.3);
    expect(tidy(7)).toBe(7);
  });

  test("coord is whole only when asked", () => {
    expect(coord(4.6, false)).toBe(4.6);
    expect(coord(4.6, true)).toBe(5);
  });

  test("collider points keep decimals", () => {
    expect(formatPoint([1.234, -5])).toBe("1.23,-5");
    expect(parsePoints(["1.5,2.25"])).toEqual([[1.5, 2.25]]);
  });
});

describe("undo of Inspector edits", () => {
  test("a collider point edit undoes and redoes", () => {
    const id = fresh();
    const before = prop(id, "collider.points");
    store.setProp(id, "collider.points", ["0,0", "1,0", "0,1"]);
    expect(store.history.canUndo()).toBe(true);
    step("undo");
    expect(prop(id, "collider.points")).toEqual(before);
    step("redo");
    expect(prop(id, "collider.points")).toEqual(["0,0", "1,0", "0,1"]);
  });

  test("a burst of changes to one prop is one step", () => {
    const id = fresh();
    const before = prop(id, "x");
    for (const x of [1, 2, 3, 4]) store.setProp(id, "x", x);
    step("undo");
    expect(prop(id, "x")).toBe(before);
    expect(store.history.canUndo()).toBe(false);
  });

  test("different props are separate steps", () => {
    const id = fresh();
    store.setProp(id, "x", 1);
    store.setProp(id, "y", 2);
    step("undo");
    expect(prop(id, "x")).toBe(1);
    expect(prop(id, "y")).not.toBe(2);
  });

  test("a new edit clears redo", () => {
    const id = fresh();
    store.setProp(id, "x", 1);
    step("undo");
    store.setProp(id, "y", 2);
    expect(store.history.canRedo()).toBe(false);
  });
});

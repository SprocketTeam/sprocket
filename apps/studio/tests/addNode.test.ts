import { describe, expect, test } from "vite-plus/test";
import { otherKind } from "../src/editor/scene/createNodeDialog.ts";
import { createNode } from "../src/project/model.ts";
import { sampleProject } from "../src/project/sample.ts";
import { store } from "../src/project/store.ts";

let workspaces = 0;

function fresh() {
  store.openWorkspace(`add-node-test-${++workspaces}`, sampleProject);
  return store.state.project.scenes[0]!.root!;
}

describe("Add Node", () => {
  test("goes right below the node it's added after, next to it", () => {
    const root = fresh();
    const first = root.children[0]!;
    const id = store.addNode(null, "Button", first.id)!;
    const children = store.state.project.scenes[0]!.root!.children;
    expect(children[1]!.id).toBe(id);
    expect(children[0]!.id).toBe(first.id);
    expect(children[0]!.children.some((c) => c.id === id)).toBe(false);
  });

  test("added after the root, it goes inside at the end", () => {
    const root = fresh();
    const id = store.addNode(null, "Button", root.id)!;
    expect(store.state.project.scenes[0]!.root!.children.at(-1)!.id).toBe(id);
  });

  test("Create Node folds pages' nodes away inside a Canvas, and 2D nodes on the page around it", () => {
    const sprite = createNode("Sprite", "Hero");
    const canvas = { ...createNode("Canvas", "Game"), children: [sprite] };
    const page = { ...createNode("Container", "Page"), children: [canvas] };
    expect(otherKind(page, page.id)).toBe("Node2D");
    expect(otherKind(page, null)).toBe("Node2D");
    expect(otherKind(page, canvas.id)).toBe("Control");
    expect(otherKind(page, sprite.id)).toBe("Control");
    expect(otherKind(createNode("Group2D", "Level"), null)).toBe("Control");
  });
});

import { expect, test } from "vite-plus/test";
import { createNode } from "../src/project/model.ts";
import type { CloneView } from "../src/project/session.ts";
import { guidesOf } from "../src/editor/panels/hierarchy/guides.ts";
import { hiddenClones, treeRows } from "../src/editor/panels/hierarchy/treeRows.ts";
import { rowKey } from "../src/ui/rowKeys.ts";

const press = (key: string, held: Partial<KeyboardEvent> = {}) => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...held,
});

test("Enter renames on a Mac and opens elsewhere, unless the setting says", () => {
  expect(rowKey(press("Enter"), "auto", "mac")).toBe("rename");
  expect(rowKey(press("Enter"), "auto", "win")).toBe("open");
  expect(rowKey(press("Enter"), "auto", "linux")).toBe("open");
  expect(rowKey(press("Enter"), "open", "mac")).toBe("open");
  expect(rowKey(press("Enter"), "rename", "win")).toBe("rename");
  expect(rowKey(press("F2"), "open", "mac")).toBe("rename");
  expect(rowKey(press("ArrowDown", { metaKey: true }), "auto", "mac")).toBe("open");
  expect(rowKey(press("ArrowDown"), "auto", "mac")).toBeNull();
  expect(rowKey(press("Enter", { metaKey: true }), "auto", "mac")).toBeNull();
});

// a > (b > c), d > e
const rows = [
  { key: "a", depth: 0 },
  { key: "b", depth: 1 },
  { key: "c", depth: 2 },
  { key: "d", depth: 1 },
  { key: "e", depth: 2 },
];

test("only the lines to and from the picked rows show", () => {
  const lines = (picked: string[]) => Object.fromEntries(guidesOf(rows, picked, "selected"));
  expect(lines([])).toEqual({});
  expect(lines(["a"])).toEqual({ b: [0], c: [0], d: [0], e: [0] });
  expect(lines(["b"])).toEqual({ b: [0], c: [1] });
  expect(lines(["d"])).toEqual({ b: [0], c: [0], d: [0], e: [1] });
  expect(lines(["e"])).toEqual({ b: [0], c: [0], d: [0], e: [0, 1] });
});

test("all lines, or none", () => {
  expect(guidesOf(rows, [], "all").get("e")).toEqual([0, 1]);
  expect(guidesOf(rows, ["e"], "off").size).toBe(0);
});

test("hidden clones leave the tree and are counted", () => {
  const root = createNode("Container", "Main");
  const box = createNode("Container", "Box");
  root.children = [box];
  const clones: CloneView[] = [
    { key: "c1", of: box.id, within: "", ids: { [box.id]: "c1" } },
    { key: "c2", of: box.id, within: "", ids: { [box.id]: "c2" } },
  ];
  const made = new Map([[root.id, [{ key: "s1", node: createNode("Label", "Coin") }]]]);
  const show = (clonesToo: boolean) =>
    treeRows(root, clones, made, new Set(), new Set(), clonesToo).map((r) => r.kind);
  expect(show(false)).toEqual(["node", "node"]);
  expect(show(true).filter((kind) => kind !== "node")).toHaveLength(3);
  expect(hiddenClones(clones, made)).toEqual({ clones: 2, spawned: 1, total: 3 });
});

import { describe, expect, test } from "vite-plus/test";
import { importSvg } from "../src/project/svgImport.ts";
import { emptyDoc, parseDoc, readDoc, writeSvg, type Shape } from "../src/project/vector.ts";
import {
  arranged,
  grouped,
  groupPath,
  hiddenShapes,
  movedTo,
  pasted,
  pieceOf,
  shapesIn,
  sharedParent,
  ungrouped,
  unitAt,
} from "../src/project/vectorGroups.ts";

const shape = (id: string): Shape => ({
  id,
  kind: "rect",
  x: 0,
  y: 0,
  w: 4,
  h: 4,
  radius: 0,
  fill: "#ff0000",
  stroke: "none",
  strokeWidth: 0,
  rotation: 0,
  opacity: 1,
});
const flat = { ...emptyDoc(16, 16), shapes: ["a", "b", "c", "d", "e"].map(shape) };
const order = (doc: { shapes: Shape[] }) => doc.shapes.map((s) => s.id).join("");
const ids = () => {
  let n = 0;
  return () => `n${++n}`;
};

describe("vector groups", () => {
  test("a group goes where its front shape was, and comes back from the SVG", () => {
    const doc = grouped(flat, ["a", "c"], "g");
    expect(order(doc)).toBe("bacde");
    expect(shapesIn(doc, "g")).toEqual(["a", "c"]);
    const svg = writeSvg(doc);
    expect(svg).toContain("<g><rect");
    expect(readDoc(svg)).toEqual(doc);
  });

  test("grouping needs two things, and a group counts as one", () => {
    expect(grouped(flat, ["a"], "g")).toBe(flat);
    const doc = grouped(flat, ["a", "b"], "g");
    expect(grouped(doc, ["a", "b"], "h")).toBe(doc);
    const outer = grouped(doc, ["a", "b", "c"], "h");
    expect(groupPath(outer, "a")).toEqual(["h", "g"]);
    expect(groupPath(outer, "c")).toEqual(["h"]);
  });

  test("grouping inside a group stays inside it", () => {
    const doc = grouped(grouped(flat, ["a", "b", "c", "d"], "g"), ["a", "b"], "h");
    expect(groupPath(doc, "a")).toEqual(["g", "h"]);
    expect(order(doc)).toBe("abcde");
  });

  test("ungrouping takes one level apart and keeps hidden things hidden", () => {
    const nested = grouped(grouped(flat, ["a", "b"], "g"), ["a", "b", "c"], "h");
    const doc = { ...nested, groups: nested.groups!.map((g) => ({ ...g, hidden: g.id === "h" })) };
    const apart = ungrouped(doc, ["a", "b", "c"]);
    expect(groupPath(apart, "a")).toEqual(["g"]);
    expect([...hiddenShapes(apart)]).toEqual(["a", "b", "c"]);
    expect(ungrouped(apart, ["a", "b"]).groups).toBeUndefined();
  });

  test("a click picks the outer group, then what's inside the opened one", () => {
    const doc = grouped(grouped(flat, ["a", "b"], "g"), ["a", "b", "c"], "h");
    expect(unitAt(doc, "a", null)).toEqual({ id: "h", within: null });
    expect(unitAt(doc, "a", "h")).toEqual({ id: "g", within: "h" });
    expect(unitAt(doc, "a", "g")).toEqual({ id: "a", within: "g" });
    expect(unitAt(doc, "c", "g")).toEqual({ id: "c", within: "h" });
    expect(unitAt(doc, "e", "g")).toEqual({ id: "e", within: null });
  });

  test("arranging moves a group as one, and a shape only within its group", () => {
    const doc = grouped(flat, ["a", "b"], "g");
    expect(order(arranged(doc, ["a", "b"], 1, false))).toBe("cabde");
    expect(order(arranged(doc, ["a", "b"], 1, true))).toBe("cdeab");
    expect(order(arranged(doc, ["a"], 1, true))).toBe("bacde");
  });

  test("dragging into, out of, and beside groups", () => {
    const doc = grouped(flat, ["b", "c"], "g");
    const into = movedTo(doc, ["e"], { id: "g", where: "into" });
    expect(shapesIn(into, "g")).toEqual(["b", "c", "e"]);
    const out = movedTo(into, ["b"], { id: "d", where: "above" });
    expect(order(out)).toBe("acedb");
    expect(groupPath(out, "b")).toEqual([]);
    expect(movedTo(doc, ["g"], { id: "b", where: "above" })).toBe(doc);
    // The last shape out takes the group with it.
    expect(movedTo(doc, ["b", "c"], null).groups).toBeUndefined();
  });

  test("copies keep their groups, under new ids, beside the original", () => {
    const doc = grouped(grouped(flat, ["a", "b"], "g"), ["a", "b", "c"], "h");
    const scope = sharedParent(doc, ["a", "b"]);
    expect(scope).toBe("h");
    const { doc: next, picked } = pasted(doc, pieceOf(doc, ["a", "b"]), ids(), (s) => s, scope);
    expect(picked).toHaveLength(2);
    expect(groupPath(next, picked[0]!)).toEqual(["h", "n1"]);
    expect(new Set(next.shapes.map((s) => s.id)).size).toBe(7);
  });

  test("a hidden group isn't drawn", () => {
    const doc = grouped(flat, ["a", "b"], "g");
    const svg = writeSvg({ ...doc, groups: [{ id: "g", hidden: true }] });
    expect(svg.match(/<rect/g)).toHaveLength(3);
  });

  test("groups that hold each other, or don't exist, are dropped", () => {
    const doc = parseDoc({
      ...flat,
      shapes: [
        { ...shape("a"), group: "x" },
        { ...shape("b"), group: "gone" },
      ],
      groups: [{ id: "x", parent: "y" }, { id: "y", parent: "x" }, { id: "empty" }, 5],
    })!;
    expect(order(doc)).toBe("ab");
    expect(groupPath(doc, "b")).toEqual([]);
    expect(doc.groups!.every((g) => groupPath(doc, g.id).length < 2)).toBe(true);
    expect(parseDoc(doc)).toEqual(doc);
  });

  test("an imported SVG keeps its groups, but not one around everything or one thing", () => {
    const doc = importSvg(
      `<svg viewBox="0 0 9 9"><g id="all"><g id="Wheels"><circle r="1"/><circle r="2"/></g><g id="Body"><rect width="3" height="3"/></g></g></svg>`,
      ids(),
    )!;
    expect(doc.groups).toEqual([{ id: expect.any(String), name: "Wheels" }]);
    expect(doc.shapes.map((s) => s.name)).toEqual([undefined, undefined, "Body"]);
  });
});

import { b, SELF, types } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { createNode, findFile, locateNode, type Project } from "../src/project/model.ts";
import { findReferences, isTaken, renameSymbol, symbolAt } from "../src/project/references.ts";
import { store } from "../src/project/store.ts";
import { referenceLines, wordAt } from "../src/editor/shell/references.ts";
import { undo } from "../src/blocks/undoBridge.ts";
import { oneScene, rootOf } from "./project.ts";

// Counter has a public `score`, a function with an input, and a local; Show reads Counter's score.
function project() {
  const score = b.let("score", b.num(0), types.number);
  score.public = true;
  const readScore = b.v("score");
  const readInput = b.v("by");
  const local = b.let("next", b.op(readScore, "+", readInput));
  const readLocal = b.v("next");
  const setScore = b.set("score", readLocal);
  const add = b.fn("add", { by: types.number }, types.void, [local, setScore]);
  const call = b.do(b.call("add", b.num(1)));
  const root = createNode("Container", "Main");
  const counter = {
    ...createNode("Label", "Counter"),
    scripts: ["counter"],
    fields: { counter: { score: 5 } },
  };
  const show = { ...createNode("Label", "Show"), scripts: ["show"] };
  root.children = [counter, show];
  const setText = b.setProp(SELF, "text", b.call("toText", b.prop("Counter", "score")));
  const hide = b.setProp("Counter", "visible", b.bool(false));
  const made: Project = {
    ...oneScene(root),
    files: [
      {
        id: "counter",
        name: "Counter",
        extends: "Label",
        program: b.program({
          globals: [score],
          functions: [add],
          scripts: [b.onStart([call])],
        }),
      },
      {
        id: "show",
        name: "Show",
        extends: "Label",
        program: b.program({ scripts: [b.onStart([setText, hide])] }),
      },
    ],
  };
  return {
    made,
    score,
    readScore,
    readInput,
    local,
    readLocal,
    setScore,
    add,
    call,
    setText,
    hide,
  };
}

const places = (p: Project, target: Parameters<typeof findReferences>[1]) =>
  findReferences(p, target).map((r) => `${r.scriptId}:${r.id}${r.declares ? " made" : ""}`);

describe("a public script variable", () => {
  test("lists its uses here and in the scripts that read it on the node", () => {
    const { made, score, readScore, setScore } = project();
    const target = symbolAt(made, "counter", setScore.id)!;
    expect(target).toEqual({ kind: "variable", scriptId: "counter", id: score.id });
    expect(places(made, target)).toEqual([
      `counter:${score.id} made`,
      `counter:${readScore.id}`,
      `counter:${setScore.id}`,
      expect.stringMatching(/^show:/),
    ]);
  });

  test("is found from another script by its name in code, and the node by the node's", () => {
    const { made, score, setText } = project();
    expect(symbolAt(made, "show", setText.id, "score")).toEqual({
      kind: "variable",
      scriptId: "counter",
      id: score.id,
    });
    expect(symbolAt(made, "show", setText.id, "Counter")).toEqual({
      kind: "node",
      id: rootOf(made).children[0]!.id,
    });
    expect(symbolAt(made, "show", setText.id, "text")).toBeUndefined();
  });

  test("renames in both scripts and in the value the node sets", () => {
    const { made, score } = project();
    const target = { kind: "variable", scriptId: "counter", id: score.id } as const;
    const next = renameSymbol(made, target, "points");
    expect(rootOf(next).children[0]!.fields).toEqual({ counter: { points: 5 } });
    expect(JSON.stringify(next.files)).not.toContain("score");
    expect(findReferences(next, target)).toHaveLength(findReferences(made, target).length);
  });
});

test("a function's uses are its calls, and an input's stay in it", () => {
  const { made, add, call, readInput } = project();
  const fn = symbolAt(made, "counter", call.id)!;
  expect(fn).toEqual({ kind: "function", scriptId: "counter", id: add.id });
  expect(findReferences(made, fn)).toHaveLength(2);
  const input = symbolAt(made, "counter", readInput.id)!;
  expect(input).toEqual({ kind: "input", scriptId: "counter", id: add.id, index: 0 });
  if (input.kind !== "input") return;
  const next = renameSymbol(made, input, "amount");
  expect(findFile(next, "counter")!.program.functions[0]!.params[0]!.name).toBe("amount");
  expect(isTaken(made, input, "score")).toBe(true);
  expect(isTaken(made, input, "amount")).toBe(false);
});

test("a variable made in a block is told from the script's", () => {
  const { made, local, readLocal } = project();
  const target = symbolAt(made, "counter", readLocal.id)!;
  expect(target).toEqual({ kind: "local", scriptId: "counter", id: local.id });
  expect(places(made, target)).toEqual([`counter:${local.id} made`, `counter:${readLocal.id}`]);
});

test("a node's uses are in the scripts that name it", () => {
  const { made, hide } = project();
  const target = symbolAt(made, "show", hide.id)!;
  expect(target.kind).toBe("node");
  expect(places(made, target)).toHaveLength(2);
  const next = renameSymbol(made, target, "Tally");
  expect(locateNode(next, target.id)!.node.name).toBe("Tally");
  expect(JSON.stringify(next.files![1]!.program)).not.toContain('"Counter"');
});

test("a subscene's script follows a node of the scene it's in", () => {
  const root = createNode("Container", "Main");
  const status = { ...createNode("Label", "Status"), public: true as const };
  root.children = [status, createNode("Subscenes", "Levels")];
  const base = oneScene(root);
  const level = { ...createNode("Container", "Level"), scripts: ["level"] };
  const made: Project = {
    ...base,
    scenes: [
      ...base.scenes,
      { id: "one", name: "One", parent: "scene", root: level, settings: {} },
    ],
    files: [
      {
        id: "level",
        name: "Level",
        extends: "Container",
        program: b.program({ scripts: [b.onStart([b.setProp("Status", "text", b.text("Go"))])] }),
      },
    ],
  };
  const target = { kind: "node", id: status.id } as const;
  expect(findReferences(made, target)).toHaveLength(1);
  const next = renameSymbol(made, target, "Message");
  expect(JSON.stringify(next.files)).toContain("Message");
});

test("renaming in the studio is one step to undo", async () => {
  const { made, score } = project();
  store.openWorkspace("references", () => made);
  const target = { kind: "variable", scriptId: "counter", id: score.id } as const;
  store.renameSymbol(target, "points");
  expect(JSON.stringify(store.state.project.files)).not.toContain("score");
  undo();
  await expect.poll(() => JSON.stringify(store.state.project.files)).toContain("score");
  expect(store.history.canUndo()).toBe(false);
});

test("the panel shows one row for each line, with the name marked", () => {
  const { made, score } = project();
  store.openWorkspace("reference-lines", () => made);
  const refs = findReferences(made, { kind: "variable", scriptId: "counter", id: score.id });
  const own = refs.filter((r) => r.scriptId === "counter");
  const lines = referenceLines(own, store.state.analyses.counter, "score");
  expect(lines).toHaveLength(3);
  expect(lines[0]!.declares).toBe(true);
  for (const { text, spans } of lines)
    expect(spans.map((s) => text.slice(s.start, s.end))).toContain("score");
});

test("the name under the caret", () => {
  expect(wordAt("this.score = 3", 7)).toBe("score");
  expect(wordAt("this.score = 3", 10)).toBe("score");
  expect(wordAt("this.score = 3", 14)).toBeUndefined();
  expect(wordAt("a  b", 2)).toBeUndefined();
});

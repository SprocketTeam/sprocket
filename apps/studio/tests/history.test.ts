import { describe, expect, test } from "vite-plus/test";
import { changedScripts, History, keepUntouched, UNDO_BURST_MS } from "../src/project/history.ts";
import { allScripts, updateScript, type Project } from "../src/project/model.ts";
import { sampleProject } from "../src/project/sample.ts";

const edit = (label: string, before: number, after: number, at = 0, key = "") => ({
  label,
  key,
  before,
  after,
  at,
});

describe("history", () => {
  test("project and blocks steps undo in the order they were made", () => {
    const h = new History<number>();
    h.pushProject(edit("a", 0, 1));
    h.pushBlocks("s1", "g1");
    h.pushProject(edit("b", 1, 2));
    expect(h.takeUndo()).toMatchObject([{ kind: "project", label: "b" }]);
    expect(h.takeUndo()).toMatchObject([{ kind: "blocks", scriptId: "s1" }]);
    expect(h.takeRedo()).toMatchObject([{ kind: "blocks", scriptId: "s1" }]);
    expect(h.takeRedo()).toMatchObject([{ kind: "project", label: "b" }]);
    expect(h.canRedo()).toBe(false);
  });

  test("a new step drops redo and says so", () => {
    const h = new History<number>();
    let dropped = 0;
    h.onRedoDropped = () => dropped++;
    h.pushProject(edit("a", 0, 1));
    h.takeUndo();
    h.pushBlocks("s1", "");
    expect(h.canRedo()).toBe(false);
    expect(dropped).toBe(1);
  });

  test("stacks put back into a new history undo and redo as before", () => {
    const h = new History<number>();
    h.pushProject(edit("a", 0, 1));
    h.pushBlocks("s1", "g1");
    h.pushProject(edit("b", 1, 2));
    h.takeUndo();
    const next = new History<number>();
    next.restore(JSON.parse(JSON.stringify(h.stacks())));
    expect(next.size).toEqual({ undo: 2, redo: 1 });
    expect(next.takeRedo()).toMatchObject([{ kind: "project", label: "b", after: 2 }]);
    expect(next.takeUndo()).toMatchObject([{ kind: "project", label: "b" }]);
    expect(next.takeUndo()).toMatchObject([{ kind: "blocks", scriptId: "s1" }]);
  });

  test("edits with one key in a burst are one step", () => {
    const h = new History<number>();
    h.pushProject(edit("x", 0, 1, 0, "prop:x"));
    h.pushProject(edit("x", 1, 2, UNDO_BURST_MS / 2, "prop:x"));
    h.pushProject(edit("x", 2, 3, UNDO_BURST_MS * 3, "prop:x"));
    expect(h.size.undo).toBe(2);
    const [first] = h.takeUndo();
    expect(first).toMatchObject({ before: 2, after: 3 });
    expect(h.peekUndo()).toMatchObject({ before: 0, after: 2 });
  });

  test("keyless edits never merge", () => {
    const h = new History<number>();
    h.pushProject(edit("a", 0, 1));
    h.pushProject(edit("a", 1, 2));
    expect(h.size.undo).toBe(2);
  });

  test("one Blockly group is one step; ungrouped events are a step each", () => {
    const h = new History<number>();
    h.pushBlocks("s1", "g");
    h.pushBlocks("s1", "g");
    h.pushBlocks("s2", "g");
    h.pushBlocks("s2", "");
    h.pushBlocks("s2", "");
    expect(h.size.undo).toBe(4);
  });

  test("a chained step goes with the one under it, both ways", () => {
    const h = new History<number>();
    h.pushProject(edit("a", 0, 1));
    h.pushBlocks("s1", "g");
    h.pushProject({ ...edit("follow", 1, 2), chained: true });
    const undone = h.takeUndo();
    expect(undone.map((e) => e.kind)).toEqual(["project", "blocks"]);
    const redone = h.takeRedo();
    expect(redone.map((e) => e.kind)).toEqual(["blocks", "project"]);
    expect(h.size).toEqual({ undo: 3, redo: 0 });
  });

  test("discard forgets a step that can't run anymore", () => {
    const h = new History<number>();
    h.pushBlocks("gone", "");
    const [entry] = h.takeUndo();
    h.discard(entry!);
    expect(h.size).toEqual({ undo: 0, redo: 0 });
  });

  test("keeps at most the limit", () => {
    const h = new History<number>(3);
    for (let i = 0; i < 5; i++) h.pushProject(edit(`e${i}`, i, i + 1));
    expect(h.size.undo).toBe(3);
    expect(h.takeUndo()).toMatchObject([{ label: "e4" }]);
  });
});

describe("restoring a project step", () => {
  const withProgram = (project: Project, id: string, tag: string): Project =>
    updateScript(project, id, (s) => ({ ...s, name: tag }));

  test("scripts the step didn't touch keep what they have now", () => {
    const start = sampleProject();
    const [first] = allScripts(start).map((r) => r.script.id);
    const before = { ...start, name: "Before" };
    const after = { ...start, name: "After" };
    const current = withProgram(after, first!, "edited later");
    const restored = keepUntouched(before, before, after, current);
    expect(restored.name).toBe("Before");
    expect(allScripts(restored).find((r) => r.script.id === first)!.script.name).toBe(
      "edited later",
    );
    expect(changedScripts(current, restored)).toEqual([]);
  });

  test("a script the step changed goes back", () => {
    const start = sampleProject();
    const [first] = allScripts(start).map((r) => r.script.id);
    const after = withProgram(start, first!, "renamed");
    const restored = keepUntouched(start, start, after, after);
    expect(allScripts(restored).find((r) => r.script.id === first)!.script.name).not.toBe(
      "renamed",
    );
    expect(changedScripts(after, restored)).toEqual([first]);
  });
});

describe("the steps a history panel shows", () => {
  test("are oldest first, with chained edits in one and undone ones after", () => {
    const h = new History<number>();
    h.pushProject(edit("a", 0, 1));
    h.pushProject({ ...edit("a too", 1, 2), chained: true });
    h.pushProject(edit("b", 2, 3));
    h.pushProject(edit("c", 3, 4));
    h.takeUndo();
    h.takeUndo();
    const labels = (steps: ReturnType<typeof h.steps>["done"]) =>
      steps.map((s) => s.map((e) => (e.kind === "project" ? e.label : "")));
    expect(labels(h.steps().done)).toEqual([["a", "a too"]]);
    expect(labels(h.steps().undone)).toEqual([["b"], ["c"]]);
    expect(h.steps()).toBe(h.steps());
  });

  test("say what an event group did, and tell listeners", () => {
    const h = new History<number>();
    let heard = 0;
    const stop = h.subscribe(() => heard++);
    h.pushBlocks("s1", "drag", "moved");
    h.pushBlocks("s1", "drag", "deleted");
    h.pushBlocks("s1", "new", "added");
    h.pushBlocks("s1", "new", "moved");
    h.pushBlocks("s1", "swap", "added");
    h.pushBlocks("s1", "swap", "deleted");
    expect(h.steps().done.map(([e]) => e!.kind === "blocks" && e.did)).toEqual([
      "deleted",
      "added",
      "edited",
    ]);
    expect(heard).toBe(5);
    stop();
  });
});

import { describe, expect, test } from "vite-plus/test";
import { allScripts, locateNode } from "../src/project/model.ts";
import { sampleProject } from "../src/project/sample.ts";
import { store } from "../src/project/store.ts";

let workspaces = 0;

function fresh() {
  store.openWorkspace(`timeline-test-${++workspaces}`, sampleProject);
  const root = store.state.project.scenes[0]!.root!;
  return { root, scripts: allScripts(store.state.project).map(({ script }) => script.id) };
}

describe("Timeline restore", () => {
  test("reloads every open script, even ones never reloaded before", () => {
    const { root, scripts } = fresh();
    store.renameProject("First");
    const first = store.state.timeline.at(-1)!;
    store.renameProject("Second");
    const before = { ...store.state.reloads };
    let notified = 0;
    const stop = store.subscribe(() => notified++);
    store.restore(first.id);
    stop();
    expect(notified).toBeGreaterThan(0);
    expect(store.state.project.name).toBe("First");
    for (const id of scripts) expect(store.state.reloads[id]).toBe((before[id] ?? 0) + 1);
    expect(locateNode(store.state.project, root.id)).toBeTruthy();
  });

  test("adds one entry that points at the version it brought back", () => {
    fresh();
    store.renameProject("First");
    const first = store.state.timeline.at(-1)!;
    store.renameProject("Second");
    store.restore(first.id);
    const restored = store.state.timeline.at(-1)!;
    expect(restored.label).toMatch(/^Restored to /);
    expect(restored.restoredFrom?.id).toBe(first.id);

    // Restoring that restore points back at the original, not at the restore.
    store.renameProject("Third");
    store.restore(restored.id);
    expect(store.state.timeline.at(-1)!.restoredFrom?.id).toBe(first.id);
  });

  test("can be undone", () => {
    fresh();
    store.renameProject("First");
    const first = store.state.timeline.at(-1)!;
    store.renameProject("Second");
    const { undo: steps } = store.history.size;
    store.restore(first.id);
    expect(store.history.size.undo).toBe(steps + 1);
    expect(store.undoableRestore()).toBe(store.state.timeline.at(-1));

    const step = (direction: "undo" | "redo") => {
      const batch = direction === "undo" ? store.history.takeUndo() : store.history.takeRedo();
      expect(batch).toHaveLength(1);
      store.applyHistory(batch[0] as Parameters<typeof store.applyHistory>[0], direction);
    };
    step("undo");
    expect(store.state.project.name).toBe("Second");
    expect(store.undoableRestore()).toBeUndefined();
    step("redo");
    expect(store.state.project.name).toBe("First");
    step("undo");
    step("undo");
    expect(store.state.project.name).toBe("First");
  });

  test("isn't the next thing to undo after another edit", () => {
    fresh();
    store.renameProject("First");
    const first = store.state.timeline.at(-1)!;
    store.renameProject("Second");
    store.restore(first.id);
    store.history.pushBlocks("script", "typing");
    expect(store.undoableRestore()).toBeUndefined();
  });

  test("Save adds one entry until something changes", () => {
    fresh();
    store.renameProject("First");
    const entries = store.state.timeline.length;
    store.saveNow();
    store.saveNow();
    expect(store.state.timeline).toHaveLength(entries + 1);
    expect(store.state.timeline.at(-1)!.label).toBe("Saved");
    expect(store.saveNow().ok).toBe(true);
    expect(store.state.timeline).toHaveLength(entries + 1);
  });

  test("a canvas reading back what it loaded isn't an edit", () => {
    const { scripts } = fresh();
    const id = scripts[0]!;
    const script = allScripts(store.state.project).find((s) => s.script.id === id)!.script;
    const entries = store.state.timeline.length;
    store.setScript(id, structuredClone(script.program), script.layout ?? {}, new Map(), []);
    expect(store.state.timeline).toHaveLength(entries);
  });
});

describe("handed-in Timeline", () => {
  test("goes out without ids, and comes back in place of the workspace's own", () => {
    fresh();
    store.renameProject("First");
    store.renameProject("Second");
    const history = store.handInHistory();
    expect(history.map((v) => v.project.name)).toEqual(["First", "Second"]);
    expect(history[0]).not.toHaveProperty("id");

    fresh();
    store.renameProject("Mine");
    store.putHistory(store.state.workspace, history);
    expect(store.state.timeline.map((e) => [e.id, e.project.name])).toEqual([
      [1, "First"],
      [2, "Second"],
    ]);
    store.renameProject("After");
    expect(store.state.timeline.at(-1)!.id).toBe(3);
  });
});

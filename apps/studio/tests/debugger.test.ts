import { b, types } from "@sprocket/lang";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { createNode } from "../src/project/model.ts";
import { clearBreakpoints, setLog, toggleBreakpoint } from "../src/project/breakpoints.ts";
import { AppSession } from "../src/project/session.ts";
import {
  applyBreakpoints,
  attachSession,
  evaluateHere,
  evaluateRunning,
  followWorkspace,
  getPaused,
  isPaused,
  pauseAll,
  resume,
  setVariable,
  stepInto,
  stepOut,
  stepOver,
  syncPaused,
} from "../src/editor/scene/debugger.ts";
import { setBuiltInWorkspace } from "../src/editor/shell/workspaces.ts";
import { attach, oneScene } from "./project.ts";

function counting() {
  const say = (text: string) => b.do(b.call("print", b.text(text)));
  const first = say("one");
  const second = b.set("count", b.num(2));
  const third = say("three");
  const root = createNode("Container", "Main");
  attach(root, {
    id: "main",
    name: "Main",
    program: b.program({
      globals: [b.let("count", b.num(1))],
      scripts: [b.onStart([first, second, third])],
    }),
  });
  return { project: oneScene(root), ids: [first.id, second.id, third.id] };
}

// Someone new starts in Basic, which has no Debugger.
beforeEach(() => setBuiltInWorkspace("advanced"));

describe("debugger", () => {
  test("a breakpoint pauses the app; Step runs one block, Continue the rest", () => {
    const { project, ids } = counting();
    const lines: string[] = [];
    const session = new AppSession(project, {
      print: (_node, _script, text) => lines.push(text),
      error: (_node, _script, message) => lines.push(`error: ${message}`),
      info: (message) => lines.push(`info: ${message}`),
      rewired: () => applyBreakpoints(),
    });
    attachSession(session);
    toggleBreakpoint("main", ids[1]!);
    session.run();
    session.tick(1 / 60);
    syncPaused();
    expect(lines).toEqual(["one"]);
    expect(isPaused()).toBe(true);
    expect(getPaused()).toMatchObject({ scriptId: "main", blockId: ids[1], node: "Main" });
    expect(getPaused()!.snapshot.globals).toEqual({ count: 1 });
    expect(getPaused()!.snapshot.tasks.some((t) => t.paused)).toBe(true);

    stepInto();
    expect(getPaused()).toMatchObject({ blockId: ids[2] });
    expect(getPaused()!.snapshot.globals).toEqual({ count: 2 });
    expect(lines).toEqual(["one"]);

    resume();
    expect(getPaused()).toBeNull();
    expect(lines).toEqual(["one", "three"]);

    toggleBreakpoint("main", ids[1]!);
    attachSession(null);
  });

  test("breakpoints are off in Basic, which has no Debugger, and come back in Advanced", () => {
    const { project, ids } = counting();
    const lines: string[] = [];
    const play = () => {
      const app = new AppSession(project, {
        print: (_node, _script, text) => lines.push(text),
        error: () => {},
        info: () => {},
        rewired: () => applyBreakpoints(),
      });
      attachSession(app);
      app.run();
      app.tick(1 / 60);
      syncPaused();
    };
    toggleBreakpoint("main", ids[1]!);
    try {
      setBuiltInWorkspace("basic");
      play();
      expect(isPaused()).toBe(false);
      expect(lines).toEqual(["one", "three"]);

      lines.length = 0;
      setBuiltInWorkspace("advanced" as const);
      play();
      expect(getPaused()).toMatchObject({ blockId: ids[1] });

      setBuiltInWorkspace("basic");
      followWorkspace();
      expect(getPaused()).toBeNull();
      expect(lines).toEqual(["one", "three"]);

      lines.length = 0;
      clearBreakpoints();
      setBuiltInWorkspace("advanced" as const);
      const session = new AppSession(project, {
        print: (_node, _script, text) => lines.push(text),
        error: () => {},
        info: () => {},
        rewired: () => applyBreakpoints(),
      });
      attachSession(session);
      applyBreakpoints();
      pauseAll();
      setBuiltInWorkspace("basic");
      followWorkspace();
      session.run();
      session.tick(1 / 60);
      syncPaused();
      expect(isPaused()).toBe(false);
      expect(lines).toEqual(["one", "three"]);
    } finally {
      clearBreakpoints();
      attachSession(null);
    }
  });

  test("Continue stops again at the same block with fresh values, and watches read them", () => {
    const bump = b.set("count", b.op(b.v("count"), "+", b.num(1)));
    const root = createNode("Container", "Main");
    attach(root, {
      id: "loop",
      name: "Main",
      program: b.program({
        globals: [b.let("count", b.num(0))],
        scripts: [b.onStart([b.repeat(b.num(3), [bump])])],
      }),
    });
    const session = new AppSession(oneScene(root), {
      print: () => {},
      error: () => {},
      info: () => {},
      rewired: () => applyBreakpoints(),
    });
    attachSession(session);
    toggleBreakpoint("loop", bump.id);
    session.run();
    session.tick(1 / 60);
    syncPaused();
    expect(evaluateHere("count + 10", 0)).toEqual({ ok: true, value: 10 });
    resume();
    expect(getPaused()!.snapshot.globals).toEqual({ count: 1 });
    expect(evaluateHere("count + 10", 0)).toEqual({ ok: true, value: 11 });
    expect(evaluateHere("count +", 0)).toMatchObject({ ok: false });

    setLog("loop", bump.id, "count");
    applyBreakpoints();
    resume();
    expect(getPaused()).toBeNull();
    clearBreakpoints();
    attachSession(null);
  });

  test("Step Over finishes a function call; Step Into goes in and Step Out comes back", () => {
    const say = (text: string) => b.do(b.call("print", b.text(text)));
    const inside = say("inside");
    const call = b.do(b.call("greet"));
    const after = say("after");
    const root = createNode("Container", "Main");
    attach(root, {
      id: "fn",
      name: "Main",
      program: b.program({
        functions: [b.fn("greet", {}, types.void, [inside, say("inside 2")])],
        scripts: [b.onStart([call, after])],
      }),
    });
    const lines: string[] = [];
    const session = new AppSession(oneScene(root), {
      print: (_node, _script, text) => lines.push(text),
      error: (_node, _script, message) => lines.push(`error: ${message}`),
      info: (message) => lines.push(`info: ${message}`),
      rewired: () => applyBreakpoints(),
    });
    attachSession(session);
    toggleBreakpoint("fn", call.id);

    session.run();
    session.tick(1 / 60);
    syncPaused();
    expect(getPaused()).toMatchObject({ blockId: call.id });
    stepOver();
    expect(getPaused()).toMatchObject({ blockId: after.id });
    expect(lines).toEqual(["inside", "inside 2"]);
    resume();

    lines.length = 0;
    session.run();
    session.tick(1 / 60);
    syncPaused();
    stepInto();
    expect(getPaused()).toMatchObject({ blockId: inside.id });
    stepOut();
    expect(getPaused()).toMatchObject({ blockId: after.id });
    expect(lines).toEqual(["inside", "inside 2"]);
    resume();
    expect(lines).toEqual(["inside", "inside 2", "after"]);

    toggleBreakpoint("fn", call.id);
    attachSession(null);
  });

  test("a variable changed while paused is what the script uses next", () => {
    const shown = b.do(b.call("print", b.call("toText", b.v("count"))));
    const root = createNode("Container", "Main");
    attach(root, {
      id: "edit",
      name: "Main",
      program: b.program({
        globals: [b.let("count", b.num(1))],
        scripts: [b.onStart([shown])],
      }),
    });
    const lines: string[] = [];
    const session = new AppSession(oneScene(root), {
      print: (_node, _script, text) => lines.push(text),
      error: (_node, _script, message) => lines.push(`error: ${message}`),
      info: () => {},
      rewired: () => applyBreakpoints(),
    });
    attachSession(session);
    toggleBreakpoint("edit", shown.id);
    session.run();
    session.tick(1 / 60);
    syncPaused();
    expect(setVariable("count", 42)).toBe(true);
    expect(getPaused()!.snapshot.globals).toEqual({ count: 42 });
    expect(setVariable("missing", 1)).toBe(false);
    resume();
    expect(lines).toEqual(["42"]);
    toggleBreakpoint("edit", shown.id);
    attachSession(null);
  });
});

test("a watch reads values while the app runs, and never runs what could change it", () => {
  const { project } = counting();
  const held = new Set<string>();
  const session = new AppSession(project, {
    print: () => {},
    error: () => {},
    info: () => {},
    rewired: () => {},
    keyDown: (key) => held.has(key),
  });
  attachSession(session);
  session.run();
  session.tick(1 / 60);
  expect(evaluateRunning({ text: "count + 1" })).toEqual({ ok: true, value: 3 });
  const keys = 'isKeyDown("a") && isKeyDown("b")';
  expect(evaluateRunning({ text: keys, scriptId: "main" })).toEqual({ ok: true, value: false });
  held.add("a");
  held.add("b");
  expect(evaluateRunning({ text: keys, scriptId: "main" })).toEqual({ ok: true, value: true });
  expect(evaluateRunning({ text: 'confirm("Sure?")' })).toBeUndefined();
  expect(evaluateRunning({ text: "missing" })).toBeUndefined();
  attachSession(null);
});

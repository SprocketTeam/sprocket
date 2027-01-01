import type { Program } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { programToState, stateToProgram } from "./serialize.ts";

const program = (extra: Partial<Program> = {}): Program => ({
  records: [],
  globals: [{ kind: "let", id: "g1", name: "x", value: { kind: "number", value: 1 } } as never],
  functions: [],
  scripts: [],
  notes: { g1: "about x" },
  ...extra,
});

const comment = (p: Program) => programToState(p).blocks!.blocks![0]!.icons?.comment;
const back = (p: Program) => stateToProgram(programToState(p));

describe("note views", () => {
  test("a plain note loads closed at the default size", () => {
    expect(comment(program())).toEqual({ text: "about x", pinned: false });
    const read = back(program()).program;
    expect(read.notes).toEqual({ g1: "about x" });
    expect(read.noteViews).toBeUndefined();
  });

  test("open and size round-trip", () => {
    const p = program({ noteViews: { g1: { open: true, width: 300, height: 120 } } });
    expect(comment(p)).toEqual({ text: "about x", pinned: true, width: 300, height: 120 });
    expect(back(p).program.noteViews).toEqual({ g1: { open: true, width: 300, height: 120 } });
  });

  test("the default size and a closed bubble are not saved", () => {
    const state = programToState(program());
    state.blocks!.blocks![0]!.icons = {
      comment: { text: "about x", pinned: false, width: 160, height: 80 },
    };
    expect(stateToProgram(state).program.noteViews).toBeUndefined();
  });

  test("size alone round-trips closed", () => {
    const p = program({ noteViews: { g1: { width: 200, height: 90 } } });
    expect(back(p).program.noteViews).toEqual({ g1: { width: 200, height: 90 } });
  });
});

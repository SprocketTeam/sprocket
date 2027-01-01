import * as Blockly from "blockly/core";
import { describe, expect, test } from "vite-plus/test";
import { registerBlocks } from "../src/blocks/definitions.ts";
import { programToState, stateToProgram, type WorkspaceState } from "../src/blocks/serialize.ts";
import { b, types, type Program } from "@sprocket/lang";
import { crewScript } from "../src/project/sample.ts";

registerBlocks();

function load(state: WorkspaceState) {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(state, workspace);
  return workspace;
}

describe("block definitions", () => {
  test("load and save the Crew script without losing anything", () => {
    const program = crewScript();
    const workspace = load(programToState(program));
    const saved = Blockly.serialization.workspaces.save(workspace) as WorkspaceState;
    expect(stateToProgram(saved, program).program).toEqual(program);
  });

  test("read builtins as sentences while keeping their inputs in order", () => {
    const workspace = load(programToState(crewScript()));
    const push = workspace.getBlocksByType("sp_call_statement", false)[0]!;
    const words = push.inputList.map((input) => [
      input.name,
      input.fieldRow.map((f) => f.getText()).join(" "),
    ]);
    // `push(goals, item)` reads "add (item) to (goals)".
    expect(words).toEqual([
      ["ARG1", "add"],
      ["ARG0", "to"],
    ]);
  });

  test("respawn a hole when a value is dragged out of its slot", () => {
    const workspace = load(programToState(crewScript()));
    const describe = workspace.getBlocksByType("sp_return", false)[0]!;
    describe.getInputTargetBlock("VALUE")!.unplug();
    const hole = describe.getInputTargetBlock("VALUE")!;
    expect(hole.type).toBe("sp_hole");
    expect(hole.isShadow()).toBe(true);
  });

  test("keep a variable's name in `set` before the variable's block loads", () => {
    const workspace = new Blockly.Workspace();
    const set = Blockly.serialization.blocks.append(
      { type: "sp_set", fields: { NAME: "score" } },
      workspace,
    );
    expect(set.getField("NAME")!.getText()).toBe("score");
  });

  test("split a vector prop into its name and a part dropdown, saving only the full name", () => {
    const workspace = new Blockly.Workspace();
    const tween = Blockly.serialization.blocks.append(
      { type: "sp_tween", fields: { NODE: "Frog", PROP: "scale.y" } },
      workspace,
    );
    expect(tween.getField("PROP")!.getText()).toBe("scale");
    expect(tween.getField("PART")!.getText()).toBe("y");
    const saved = Blockly.serialization.blocks.save(tween)!;
    expect(saved.fields).toEqual({ NODE: "Frog", PROP: "scale.y", EASE: "easeOut" });

    const set = Blockly.serialization.blocks.append(
      { type: "sp_set_prop", fields: { NODE: "Frog", PROP: "order" } },
      workspace,
    );
    expect(set.getField("PART")).toBeNull();
  });

  test("give a call a slot for each optional input, and leave empty ones out", () => {
    const add = b.fn("add", { n: types.number }, types.number, [b.return(b.v("n"))]);
    add.params.push({ name: "by", type: types.number, default: 1 });
    const program: Program = b.program({
      functions: [add],
      scripts: [b.onStart([b.do(b.call("print", b.call("toText", b.call("add", b.num(1)))))])],
    });
    const workspace = load(programToState(program));
    const call = workspace.getBlocksByType("sp_call", false).find((c) => c.getInput("ARG1"))!;
    expect(call.getInputTargetBlock("ARG1")!.type).toBe("sp_hole");
    const saved = Blockly.serialization.workspaces.save(workspace) as WorkspaceState;
    expect(stateToProgram(saved, program).program).toEqual(program);
  });
});

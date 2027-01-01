// @vitest-environment jsdom
import * as Blockly from "blockly/core";
import { b, type Program } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { registerBlocks, turnIntoText } from "../src/blocks/definitions.ts";
import { programToState, stateToProgram, type WorkspaceState } from "../src/blocks/serialize.ts";

registerBlocks();

const print = b.do(b.call("print", b.op(b.num(1), "+", b.num(5))));
const program = b.program({ scripts: [b.onStart([print])] });

function load(from: Program) {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(programToState(from), workspace);
  workspace.clearUndo();
  return workspace;
}
const flush = () => new Promise((done) => setTimeout(done, 50));
const right = (workspace: Blockly.Workspace) =>
  workspace.getBlocksByType("sp_binary")[0]!.getInputTargetBlock("RIGHT")!;
const shown = (block: Blockly.Block, field: string) =>
  (block.getField(field) as unknown as { getDisplayText_(): string }).getDisplayText_();

describe("text typed in a number", () => {
  test("becomes text, and one undo puts the number back", async () => {
    const workspace = load(program);
    turnIntoText(right(workspace), "abc");
    await flush();
    expect(right(workspace).isShadow()).toBe(true);
    expect(right(workspace).getFieldValue("TEXT")).toBe("abc");
    const read = stateToProgram(
      Blockly.serialization.workspaces.save(workspace) as WorkspaceState,
      program,
    ).program;
    expect(JSON.stringify(read)).toContain('"value":"abc"');

    expect(workspace.getUndoStack()).toHaveLength(1);
    // The step is kept across a reload, as JSON.
    const [step] = workspace.getUndoStack();
    expect(Blockly.Events.fromJson(step!.toJson(), workspace).toJson()).toEqual(step!.toJson());
    workspace.undo(false);
    expect(right(workspace).getFieldValue("NUM")).toBe(5);
    workspace.undo(true);
    expect(right(workspace).getFieldValue("TEXT")).toBe("abc");
  });

  test("does the same for a number on its own", async () => {
    const workspace = new Blockly.Workspace();
    const number = Blockly.serialization.blocks.append(
      { type: "sp_number", fields: { NUM: 5 } },
      workspace,
    );
    workspace.clearUndo();
    turnIntoText(number, "abc");
    await flush();
    expect(workspace.getTopBlocks(false).map((t) => t.type)).toEqual(["sp_text"]);
    workspace.undo(false);
    expect(workspace.getTopBlocks(false).map((t) => t.getFieldValue("NUM"))).toEqual([5]);
  });
});

describe("a value by itself", () => {
  const made = (type: string, field: string, value: unknown) =>
    shown(
      Blockly.serialization.blocks.append(
        { type, fields: { [field]: value } },
        new Blockly.Workspace(),
      ),
      field,
    );

  test("has quotes when it's text, and none when it's a number", () => {
    expect(made("sp_text", "TEXT", "hello")).toBe("“hello”");
    expect(made("sp_text", "TEXT", "")).toBe("“”");
    expect(made("sp_number", "NUM", 5)).toBe("5");
  });

  test("in a slot, text has them too", () => {
    const workspace = load(
      b.program({
        scripts: [
          b.onStart([b.do(b.call("print", b.text("5"))), b.do(b.call("print", b.text("hi")))]),
        ],
      }),
    );
    expect(
      workspace
        .getBlocksByType("sp_text", true)
        .map((t) => shown(t, "TEXT"))
        .toSorted(),
    ).toEqual(["“5”", "“hi”"]);
  });
});

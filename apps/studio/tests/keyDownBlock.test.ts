import * as Blockly from "blockly/core";
import { b, type Program } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { registerBlocks } from "../src/blocks/definitions.ts";
import { programToState, stateToProgram, type WorkspaceState } from "../src/blocks/serialize.ts";

registerBlocks();

function roundTrip(program: Program) {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(programToState(program), workspace);
  const saved = Blockly.serialization.workspaces.save(workspace) as WorkspaceState;
  return { program: stateToProgram(saved, program).program, workspace };
}

describe("key pressed? block", () => {
  test("a typed key shows as the key dropdown and reads back exactly", () => {
    const program = b.program({
      scripts: [
        b.everyFrame([
          b.if(b.call("keyDown", b.text("ArrowLeft")), [b.do(b.call("print", b.text("left")))]),
        ]),
      ],
    });
    const { program: back, workspace } = roundTrip(program);
    expect(back).toEqual(program);
    const block = workspace.getAllBlocks(false).find((x) => x.type === "sp_choice");
    expect(block?.isShadow()).toBe(true);
    expect(block?.getFieldValue("CHOICE")).toBe("ArrowLeft");
  });

  test("a key from a variable sits on the menu", () => {
    const program = b.program({
      globals: [b.let("jump", b.text("Space"))],
      scripts: [b.everyFrame([b.if(b.call("keyDown", b.v("jump")), [])])],
    });
    const { program: back, workspace } = roundTrip(program);
    expect(back).toEqual(program);
    const jump = workspace.getAllBlocks(false).find((x) => x.type === "sp_var")!;
    expect(jump.outputConnection!.targetConnection!.getShadowState()?.type).toBe("sp_choice");
  });
});

test("a key block runs when a key is pressed or let go", () => {
  const program = b.program({ scripts: [b.onKeyUp("Alt", []), b.onKey("Space", [])] });
  const { program: back, workspace } = roundTrip(program);
  expect(back).toEqual(program);
  const [up] = workspace.getAllBlocks(false).filter((x) => x.type === "sp_when_key");
  expect(up?.getFieldValue("WHEN")).toBe("released");
});

import * as Blockly from "blockly/core";
import { b, type Program } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { registerBlocks } from "../src/blocks/definitions.ts";
import { programToState, stateToProgram, type WorkspaceState } from "../src/blocks/serialize.ts";

registerBlocks();

describe("screen width and height blocks", () => {
  test("show as reporters with no inputs and read back exactly", () => {
    const program: Program = b.program({
      scripts: [
        b.everyFrame([
          b.do(
            b.call(
              "print",
              b.call("toText", b.op(b.call("screenWidth"), "+", b.call("screenHeight"))),
            ),
          ),
        ]),
      ],
    });
    const workspace = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(programToState(program), workspace);
    const saved = Blockly.serialization.workspaces.save(workspace) as WorkspaceState;
    expect(stateToProgram(saved, program).program).toEqual(program);
    const calls = workspace.getAllBlocks(false).filter((x) => x.type === "sp_call");
    expect(calls.some((x) => x.inputList.every((i) => !i.connection) && x.outputConnection)).toBe(
      true,
    );
  });
});

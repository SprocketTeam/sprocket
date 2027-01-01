import * as Blockly from "blockly/core";
import { describe, expect, test } from "vite-plus/test";
import { registerBlocks } from "../src/blocks/definitions.ts";
import {
  PARAM,
  programToState,
  stateToProgram,
  type BlockState,
  type WorkspaceState,
} from "../src/blocks/serialize.ts";
import { installWrapping } from "../src/blocks/wrap.ts";
import { b, types, type Program } from "@sprocket/lang";

registerBlocks();
installWrapping();

function load(state: WorkspaceState) {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(state, workspace);
  return workspace;
}

const save = (workspace: Blockly.Workspace) =>
  Blockly.serialization.workspaces.save(workspace) as WorkspaceState;

function program(): Program {
  const move = b.fn("move", { dx: types.number, label: types.text }, types.void, [
    b.do(b.call("print", b.v("label"))),
  ]);
  move.params.push({ name: "times", type: types.number, default: 1 });
  return b.program({ functions: [move] });
}

const params = (block: Blockly.Block) =>
  block.inputList
    .filter((input) => input.name.startsWith("PARAM"))
    .map((input) => {
      const param = input.connection!.targetBlock()!;
      return [input.name, param.type, param.isShadow(), param.getField("PARAM")!.getText()];
    });

describe("function parameters", () => {
  test("sit in the definition as parameter blocks", () => {
    const workspace = load(programToState(program()));
    const define = workspace.getBlocksByType("sp_function", false)[0]!;
    expect(params(define)).toEqual([
      ["PARAM0", PARAM, true, "dx: number"],
      ["PARAM1", PARAM, true, "label: text"],
      ["PARAM2", PARAM, true, "times: number = 1"],
    ]);
    expect(workspace.getTopBlocks(false)).toHaveLength(1);
  });

  test("save to the same program, also after a round trip through Blockly's own format", () => {
    const start = program();
    const workspace = load(programToState(start));
    expect(stateToProgram(save(workspace), start).program).toEqual(start);

    const again = load(save(workspace));
    const define = again.getBlocksByType("sp_function", false)[0]!;
    expect(params(define)).toHaveLength(3);
    expect(again.getAllBlocks(false).filter((block) => block.type === PARAM)).toHaveLength(3);
    expect(again.getTopBlocks(false)).toHaveLength(1);
    expect(stateToProgram(save(again), start).program).toEqual(start);
  });

  test("load a definition saved before parameters were blocks", () => {
    const old: BlockState = {
      type: "sp_function",
      id: "fn",
      fields: { NAME: "jump" },
      extraState: { params: [{ name: "height", type: types.number }], returns: types.void },
    };
    const workspace = load({ blocks: { languageVersion: 0, blocks: [old] } });
    const define = workspace.getBlockById("fn")!;
    expect(params(define)).toEqual([["PARAM0", PARAM, true, "height: number"]]);
  });

  test("stack on their own rows and still save the same", () => {
    const start = program();
    const state = programToState(start, {
      [start.functions[0]!.id]: { x: 0, y: 0, inputs: "column" },
    });
    const workspace = load(state);
    const define = workspace.getBlocksByType("sp_function", false)[0]!;
    expect(define.inputList.map((input) => input.name)).toEqual([
      "SIGNATURE",
      "BREAK0",
      "PARAM0",
      "BREAK1",
      "PARAM1",
      "BREAK2",
      "PARAM2",
      "BREAK3",
      "END",
    ]);
    expect(stateToProgram(save(workspace), start).program).toEqual(start);
  });

  test("sit in a method's header, above its body", () => {
    const start = b.program({
      classes: [
        {
          id: "c",
          name: "Ship",
          members: [
            {
              kind: "method",
              id: "m",
              name: "steer",
              params: [{ name: "angle", type: types.number }],
              returns: types.void,
              body: [],
              access: "public",
              static: false,
            },
          ],
        },
      ],
    });
    const workspace = load(programToState(start));
    const method = workspace.getBlockById("m")!;
    expect(method.inputList.map((input) => input.name)).toEqual([
      "SIGNATURE",
      "PARAM0",
      "END",
      "BODY",
    ]);
    expect(stateToProgram(save(workspace), start).program).toEqual(start);
  });

  test("take no other block, and go in no other slot", () => {
    const workspace = load(programToState(program()));
    const define = workspace.getBlocksByType("sp_function", false)[0]!;
    const slot = define.getInput("PARAM0")!.connection!;
    const param = slot.targetBlock()!;
    const number = Blockly.serialization.blocks.append({ type: "sp_number" }, workspace);
    const checker = workspace.connectionChecker;
    expect(checker.canConnect(slot, number.outputConnection, false)).toBe(false);
    const print = Blockly.serialization.blocks.append(
      { type: "sp_call_statement", extraState: { name: "print", arity: 1 } },
      workspace,
    );
    const hole = print.getInput("ARG0")!.connection!;
    expect(checker.canConnect(hole, param.outputConnection, false)).toBe(false);
  });
});

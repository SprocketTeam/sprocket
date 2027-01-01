import * as Blockly from "blockly/core";
import { b, types, type Program } from "@sprocket/lang";
import { expect, test } from "vite-plus/test";
import { registerBlocks } from "../src/blocks/definitions.ts";
import {
  ANY,
  programToState,
  stateToProgram,
  type WorkspaceState,
} from "../src/blocks/serialize.ts";

registerBlocks();

const inputs = { event: types.text, animation: types.text };

function load(program: Program) {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(programToState(program), workspace);
  const block = workspace.getAllBlocks(false).find((x) => x.type === "sp_when_signal")!;
  const back = () =>
    stateToProgram(Blockly.serialization.workspaces.save(workspace) as WorkspaceState, program)
      .program;
  return { block, back };
}
const chips = (block: Blockly.Block) => (block.getInput("PARAMS")?.fieldRow.length ?? 1) - 1;

test("an animation event shows its event input only for any event", () => {
  const every = b.program({ scripts: [b.on("Drum", "animationEvent", inputs, [])] });
  const { block, back } = load(every);
  expect(block.getField("FILTER")?.getText()).toBe("any");
  expect(chips(block)).toBe(2);
  expect(back()).toEqual(every);
  block.setFieldValue("hit", "FILTER");
  expect(chips(block)).toBe(1);
  expect(back().scripts[0]!.event).toMatchObject({ filter: "hit" });
  block.setFieldValue(ANY, "FILTER");
  expect(chips(block)).toBe(2);
  expect(back()).toEqual(every);
});

test("a picked animation event reads back exactly", () => {
  const one = b.program({ scripts: [b.on("Drum", "animationEvent", inputs, [], "hit")] });
  const { block, back } = load(one);
  expect(chips(block)).toBe(1);
  expect(back()).toEqual(one);
});

// @vitest-environment jsdom
import * as Blockly from "blockly/core";
import { types, type Type } from "@sprocket/lang";
import { expect, test } from "vite-plus/test";
import { registerBlocks, setVariableType } from "../src/blocks/definitions.ts";

registerBlocks();

// Blockly records a step in a timeout after the next frame, and this one is asked for after it.
const flush = () =>
  new Promise<void>((done) => requestAnimationFrame(() => setTimeout(() => setTimeout(done))));
const list = types.list;

/** What a variable's slot has, as text, and how many blocks lie loose. */
function seen(workspace: Blockly.Workspace) {
  const block = workspace.getBlocksByType("sp_global")[0]!;
  const value = block.getInputTargetBlock("VALUE");
  const { type } = (block as unknown as { extra: { type: Type } }).extra;
  const inside =
    value?.type === "sp_list"
      ? JSON.stringify((value as unknown as { extra: object }).extra)
      : (value?.getFieldValue("NUM") ?? value?.getFieldValue("TEXT") ?? "");
  return `${JSON.stringify(type)} = ${value?.type} ${inside} ${value?.isShadow() ? "typed" : "block"}, ${workspace.getTopBlocks(false).length} on top`;
}

test("undo and redo of a variable's type bring back the value that came with it", async () => {
  const workspace = new Blockly.Workspace();
  const block = Blockly.serialization.blocks.append(
    {
      type: "sp_global",
      fields: { NAME: "scores" },
      extraState: { type: types.number },
      inputs: { VALUE: { shadow: { type: "sp_number", fields: { NUM: 7 } } } },
    },
    workspace,
  );
  workspace.clearUndo();
  const steps = [seen(workspace)];
  for (const type of [
    list(types.number),
    list(list(types.number)),
    list(list(list(types.number))),
    types.text,
    types.boolean,
    types.number,
  ]) {
    setVariableType(block as never, type);
    await flush();
    steps.push(seen(workspace));
  }
  expect(steps[2]).toContain("sp_list");
  for (let round = 0; round < 2; round++) {
    for (const step of steps.slice(0, -1).reverse()) {
      workspace.undo(false);
      await flush();
      expect(seen(workspace)).toBe(step);
    }
    for (const step of steps.slice(1)) {
      workspace.undo(true);
      await flush();
      expect(seen(workspace)).toBe(step);
    }
  }
});

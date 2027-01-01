// @vitest-environment jsdom
import * as Blockly from "blockly/core";
import { describe, expect, test } from "vite-plus/test";
import { registerBlocks, retypeLiteral } from "../src/blocks/definitions.ts";
import { programToState, stateToProgram, type WorkspaceState } from "../src/blocks/serialize.ts";
import { b, types } from "@sprocket/lang";

registerBlocks();

function load(state: WorkspaceState) {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(state, workspace);
  return workspace;
}

describe("color literals", () => {
  const printing = (value: string) =>
    programToState(b.program({ scripts: [b.onStart([b.do(b.call("print", b.text(value)))])] }));

  test("a color slot swaps its text box for a color swatch and keeps the color string", () => {
    const workspace = load(printing("red"));
    const literal = workspace.getBlocksByType("sp_text", false)[0]!;
    retypeLiteral(literal, types.color);
    const swatch = workspace.getBlocksByType("sp_color", false)[0]!;
    expect(swatch.getFieldValue("COLOR")).toBe("#ff0000");
    retypeLiteral(swatch, types.text);
    expect(workspace.getBlocksByType("sp_text", false)[0]!.getFieldValue("TEXT")).toBe("#ff0000");
  });

  test("a color literal reads back as text", () => {
    const workspace = load(printing("red"));
    retypeLiteral(workspace.getBlocksByType("sp_text", false)[0]!, types.color);
    const saved = Blockly.serialization.workspaces.save(workspace) as WorkspaceState;
    expect(JSON.stringify(stateToProgram(saved, b.program({})).program)).toContain("#ff0000");
  });
});

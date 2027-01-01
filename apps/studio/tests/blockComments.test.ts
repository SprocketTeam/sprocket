import * as Blockly from "blockly/core";
import { b, check, printTypeScript, type Program } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { registerBlocks } from "../src/blocks/definitions.ts";
import { programToState, stateToProgram, type WorkspaceState } from "../src/blocks/serialize.ts";

registerBlocks();

function program() {
  const count = b.let("count", b.num(0));
  const add = b.set("count", b.op(b.v("count"), "+", b.num(1)));
  const press = b.on("AddButton", "pressed", {}, [add]);
  return { count, add, press, program: b.program({ globals: [count], scripts: [press] }) };
}

function throughBlocks(source: Program, edit?: (workspace: Blockly.Workspace) => void) {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(programToState(source), workspace);
  edit?.(workspace);
  const saved = Blockly.serialization.workspaces.save(workspace) as WorkspaceState;
  workspace.dispose();
  return stateToProgram(saved, source).program;
}

describe("comments on blocks", () => {
  test("a comment added on a block is saved in the program, and loads back", () => {
    const { add, program: source } = program();
    const saved = throughBlocks(source, (workspace) =>
      workspace.getBlockById(add.id)!.setCommentText("One more press"),
    );
    expect(saved.notes).toEqual({ [add.id]: "One more press" });
    expect(throughBlocks(saved).notes).toEqual(saved.notes);
  });

  test("removing the comment or leaving it blank keeps nothing", () => {
    const { add, program: source } = program();
    const noted = { ...source, notes: { [add.id]: "One more press" } };
    expect(
      throughBlocks(noted, (w) => w.getBlockById(add.id)!.setCommentText(null)).notes,
    ).toBeUndefined();
    expect(
      throughBlocks(noted, (w) => w.getBlockById(add.id)!.setCommentText("  ")).notes,
    ).toBeUndefined();
  });

  test("the TypeScript view prints a comment above its line", () => {
    const { count, add, press, program: source } = program();
    const noted: Program = {
      ...source,
      notes: { [count.id]: "Presses so far", [press.id]: "Count it", [add.id]: "Two\nlines" },
    };
    const scene = {
      nodes: { AddButton: { type: "Button", props: {}, signals: { pressed: [] } } },
    };
    const { code } = printTypeScript(noted, check(noted, scene).asyncFunctions, scene);
    expect(code).toContain("// Presses so far\nlet count = 0;");
    expect(code).toContain("/* Count it */\nAddButton.pressed.listen");
    expect(code).toContain("  // Two\n  // lines\n  count = count + 1;");
  });
});

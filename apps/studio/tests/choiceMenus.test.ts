// @vitest-environment jsdom
import * as Blockly from "blockly/core";
import { b, check, types, type Program, type SceneInfo } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import {
  fitChoice,
  registerBlocks,
  retypeLiteral,
  setEditorHooks,
} from "../src/blocks/definitions.ts";
import {
  BLANK,
  choiceMenu,
  programToState,
  stateToProgram,
  type WorkspaceState,
} from "../src/blocks/serialize.ts";

registerBlocks();

const scene: SceneInfo = {
  assets: [
    { id: "a1", name: "redBrick", kind: "image" },
    { id: "a2", name: "blueBrick", kind: "image" },
  ],
  nodes: {},
};
const row = b.record("Row", { picture: types.image });
const rows = (picture: ReturnType<typeof b.text>): Program =>
  b.program({
    records: [row],
    globals: [b.let("name", b.text("asset:a1")), b.let("row", b.rec("Row", { picture }))],
  });

function load(program: Program) {
  const workspace = new Blockly.Workspace();
  setEditorHooks(workspace, {
    fillSlot: () => {},
    openDropdown: () => {},
    program: () => program,
    scene: () => scene,
  });
  Blockly.serialization.workspaces.load(programToState(program), workspace);
  return workspace;
}

/** What the canvas does after each check. */
function fit(workspace: Blockly.Workspace, program: Program) {
  const { values } = check(program, scene);
  for (const block of workspace.getAllBlocks(false))
    if (values.has(block.id)) fitChoice(block, values.get(block.id));
}

const read = (workspace: Blockly.Workspace, program: Program) =>
  stateToProgram(Blockly.serialization.workspaces.save(workspace) as WorkspaceState, program)
    .program;

const menu = (workspace: Blockly.Workspace) => workspace.getBlocksByType("sp_choice", false)[0];

describe("a menu in a slot for an Image", () => {
  test("shows the asset's name and keeps the text", () => {
    const program = rows(b.text("asset:a1"));
    const workspace = load(program);
    fit(workspace, program);
    const choice = menu(workspace)!;
    expect(choice.isShadow()).toBe(true);
    expect(choice.getField("CHOICE")!.getText()).toBe("redBrick");
    const options = (choice.getField("CHOICE") as Blockly.FieldDropdown).getOptions(false);
    expect(options.map(([label]) => label)).toEqual(["redBrick", "blueBrick", "None"]);
    expect(read(workspace, program)).toEqual(program);
  });

  test("a web address stays text, and an empty slot is a blank menu that's still empty", () => {
    const web = rows(b.text("https://example.com/a.png"));
    const workspace = load(web);
    fit(workspace, web);
    expect(menu(workspace)).toBeUndefined();

    const empty = rows(b.hole());
    const blank = load(empty);
    fit(blank, empty);
    expect(menu(blank)!.getFieldValue("CHOICE")).toBe(BLANK);
    expect(read(blank, empty)).toEqual(empty);
  });

  test("a reporter goes over it, and taking it out brings the menu back", () => {
    const program = rows(b.v("name"));
    const workspace = load(program);
    fit(workspace, program);
    expect(read(workspace, program)).toEqual(program);
    workspace.getBlocksByType("sp_var", false)[0]!.unplug();
    expect(menu(workspace)!.isShadow()).toBe(true);
  });

  test("goes back to text when the slot takes any text", () => {
    const program = rows(b.text("asset:a1"));
    const workspace = load(program);
    fit(workspace, program);
    const choice = menu(workspace)!;
    retypeLiteral(choice, types.text);
    fitChoice(choice, undefined);
    expect(menu(workspace)).toBeUndefined();
    expect(read(workspace, program)).toEqual(program);
  });

  test("empties when the slot takes other values", () => {
    const program = rows(b.text("asset:a1"));
    const workspace = load(program);
    fit(workspace, program);
    fitChoice(menu(workspace)!, { kind: "key" }, true);
    expect(menu(workspace)!.getFieldValue("CHOICE")).toBe(BLANK);
  });
});

test("a preview uses the name the menu was made with", () => {
  const workspace = new Blockly.Workspace();
  const block = Blockly.serialization.blocks.append(
    choiceMenu("asset:a1", { kind: "image" }, "redBrick"),
    workspace,
  );
  expect(block.getField("CHOICE")!.getText()).toBe("redBrick");
});

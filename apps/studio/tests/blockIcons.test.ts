import * as Blockly from "blockly/core";
import { BLOCK_ICONS, builtins, defineExtension, registerExtension } from "@sprocket/lang";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { BLOCK_ICON_PATHS } from "../src/blocks/blockIconPaths.ts";
import { blockIcon } from "../src/blocks/blockIcons.ts";
import { registerBlocks, registerExtensionBlocks } from "../src/blocks/definitions.ts";
import { extensionType, LITERALS } from "../src/blocks/serialize.ts";

registerBlocks();

// Made blocks fix up their slots on change events, which need a rendered canvas.
beforeAll(() => Blockly.Events.disable());
afterAll(() => Blockly.Events.enable());

describe("block icons", () => {
  test("every icon an extension can name has a drawing", () => {
    expect(Object.keys(BLOCK_ICON_PATHS).sort()).toEqual([...BLOCK_ICONS].sort());
  });

  test("every built-in block that isn't a literal or menu has an icon", () => {
    const workspace = new Blockly.Workspace();
    const missing = Object.keys(Blockly.Blocks)
      .filter((type) => type.startsWith("sp_") && !LITERALS.has(type) && type !== "sp_hole")
      .map((type) => workspace.newBlock(type))
      .filter((block) => !block.getStyleName().endsWith("_literal") && !blockIcon(block))
      .map((block) => block.type);
    expect(missing).toEqual([]);
  });

  test("calls to built-in functions take the function's icon", () => {
    const workspace = new Blockly.Workspace();
    for (const name of Object.keys(builtins)) {
      const block = workspace.newBlock("sp_call");
      Reflect.set(block, "extra", { name });
      expect(blockIcon(block), name).toBeDefined();
    }
    const wait = workspace.newBlock("sp_call_statement");
    Reflect.set(wait, "extra", { name: "wait" });
    expect(blockIcon(wait)).toBe("hourglass");
  });

  test("an extension's block shows the icon it names", () => {
    const extension = defineExtension({
      id: "test.icons",
      name: "Icons",
      version: "1.0.0",
      publisher: "Test",
      description: "",
      module: "./icons",
      permissions: ["blocks"],
      contributes: {
        blocks: [
          { opcode: "ping", kind: "statement", text: "ping", icon: "send", doc: "", print: {} },
        ],
      },
      behaviors: {},
    });
    registerExtension(extension);
    registerExtensionBlocks(extension);
    const block = new Blockly.Workspace().newBlock(extensionType("test.icons", "ping"));
    expect(blockIcon(block)).toBe("send");
  });
});

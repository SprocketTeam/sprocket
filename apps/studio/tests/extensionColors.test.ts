import { defineExtension, types } from "@sprocket/lang";
import * as Blockly from "blockly/core";
import { expect, test } from "vite-plus/test";
import { registerBlocks, registerExtensionBlocks } from "../src/blocks/definitions.ts";
import { extensionType } from "../src/blocks/serialize.ts";
import { themes } from "../src/blocks/workspace.ts";

test("an extension's color is known before its first block is drawn", () => {
  registerExtensionBlocks(
    defineExtension({
      id: "test.color",
      name: "Color",
      version: "1.0.0",
      publisher: "Test",
      description: "",
      color: "#4C97FF",
      permissions: ["blocks"],
      contributes: {},
      behaviors: {},
    }),
  );
  // Blockly draws a style it doesn't have in black.
  for (const theme of Object.values(themes))
    expect(theme.blockStyles["ext-test-color"]?.colourPrimary).toMatch(/^#(?!000000)/);
});

test("an extension's block keeps its words between its slots", () => {
  registerBlocks();
  registerExtensionBlocks(
    defineExtension({
      id: "test.words",
      name: "Words",
      version: "1.0.0",
      publisher: "Test",
      description: "",
      permissions: ["blocks"],
      contributes: {
        blocks: [
          {
            opcode: "value",
            icon: "bolt",
            kind: "reporter",
            text: "room [KEY] default [OTHER] here",
            returns: types.any,
            doc: "",
            args: {
              KEY: { type: types.text, default: "" },
              OTHER: { type: types.text, default: "" },
            },
            print: { code: "" },
          },
        ],
      },
      behaviors: {},
    }),
  );
  const block = new Blockly.Workspace().newBlock(extensionType("test.words", "value"));
  expect(
    block.inputList.map((i) => [i.fieldRow.map((f) => f.getText()).join(" "), i.name]),
  ).toEqual([
    ["room", "ARG0"],
    ["default", "ARG1"],
    ["here", ""],
  ]);
});

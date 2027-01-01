import {
  b,
  builtins,
  check,
  registerExtension,
  types,
  unregisterExtension,
  type Extension,
} from "@sprocket/lang";
import * as Blockly from "blockly/core";
import { afterAll, beforeAll, expect, test } from "vite-plus/test";
import { NETWORKING_BLOCKS } from "@sprocket/multiplayer/blocks";
import { completionsAt, rank, setEnabledExtensions } from "../src/blocks/completion.ts";
import { registerBlocks, registerExtensionBlocks } from "../src/blocks/definitions.ts";
import { stateToProgram, type WorkspaceState } from "../src/blocks/serialize.ts";

const statement = (opcode: string, text: string, args: object) => ({
  opcode,
  kind: "statement",
  text,
  doc: "Does it.",
  args,
  print: { code: `${opcode}();` },
});

const networking = {
  id: "test.networking",
  name: "Networking",
  module: "@test/networking",
  blocks: NETWORKING_BLOCKS,
  behaviors: {},
} as unknown as Extension;

const kinds = {
  id: "test.kinds",
  name: "Kinds",
  module: "@test/kinds",
  blocks: [
    statement("kinds", "try [NUMBER] [KEEP] [ANY] [EMPTY] [NONE]", {
      NUMBER: { type: types.number, default: 4 },
      KEEP: { type: types.boolean, default: true },
      ANY: { type: types.any, default: 7 },
      EMPTY: { type: types.any, default: "" },
      NONE: { type: types.text },
    }),
  ],
  behaviors: {},
} as unknown as Extension;

beforeAll(() => {
  registerBlocks();
  for (const extension of [networking, kinds]) {
    registerExtension(extension);
    registerExtensionBlocks(extension);
  }
  setEnabledExtensions(() => [networking.id, kinds.id]);
});
afterAll(() => {
  setEnabledExtensions(() => []);
  for (const extension of [networking, kinds]) unregisterExtension(extension.id);
});

const program = b.program({ stores: [{ id: "s", name: "Scores", value: types.number }] });
const found = (query: string) =>
  rank(completionsAt(program, check(program), { kind: "top" }), query, []);

/** A block from the Add Block menu, on a canvas. */
function added(key: string) {
  const { items } = completionsAt(program, check(program), { kind: "top" });
  const workspace = new Blockly.Workspace();
  Blockly.serialization.blocks.append(items.find((c) => c.key === key)!.block as never, workspace);
  return workspace.getTopBlocks(false)[0]!;
}

const shown = (block: Blockly.Block, i: number) =>
  block
    .getInputTargetBlock(`ARG${i}`)!
    .inputList.flatMap((input) => input.fieldRow.map((f) => f.getText()))
    .join("");

test("an extension's defaults are real values in the block that's added", () => {
  expect(shown(added("ext:test.networking:sendText"), 1)).toBe("https://example.com/api");
  const connect = added("ext:test.networking:connectTo");
  const start = connect.workspace.newBlock("sp_when_started");
  start.nextConnection!.connect(connect.previousConnection!);
  const saved = Blockly.serialization.workspaces.save(connect.workspace) as WorkspaceState;
  const [script] = stateToProgram(saved, program).program.scripts;
  expect(script!.body[0]).toMatchObject({ args: [{ kind: "text", value: "wss://example.com" }] });
});

test("a default can be a number or true or false, and empty text leaves a slot open", () => {
  const block = added("ext:test.kinds:kinds");
  const types = [0, 1, 2, 3, 4].map((i) => block.getInputTargetBlock(`ARG${i}`)!.type);
  expect(types).toEqual(["sp_number", "sp_boolean", "sp_number", "sp_hole", "sp_text"]);
  expect([0, 1, 2].map((i) => shown(block, i))).toEqual(["4", "true", "7"]);
});

test("storage blocks start with an example key", () => {
  for (const name of ["storageGet", "storagePut", "storageDelete", "storageHas"])
    expect(shown(added(`builtin:${name}`), builtins[name]!.params.indexOf("key"))).toBe("score");
});

test("a renamed block is still found by its old words", () => {
  const old: [string, string][] = [
    ["answer to sending", "ext:test.networking:sendText"],
    ["online", "ext:test.networking:isOnline"],
    ["connected", "ext:test.networking:connected"],
    ["connection's message", "ext:test.networking:connectionMessage"],
    ["reconnecting", "ext:test.networking:reconnecting"],
    ["players in public room", "ext:test.networking:publicRoomPlayers"],
    ["player is here", "ext:test.networking:playerHere"],
    ["message's player number", "ext:test.networking:messageFrom"],
    ["player that changed", "ext:test.networking:changedPlayer"],
    ["player numbers", "ext:test.networking:playerNumbers"],
    ["create room as", "ext:test.networking:createRoomWithCode"],
    ["batch or ms", "ext:sprocket.pacer:batch"],
    ["from up to", "builtin:sliceText"],
    ["hit stop for seconds", "builtin:hitStop"],
    ["seconds into", "builtin:soundTime"],
  ];
  for (const [words, key] of old)
    expect(
      found(words)
        .slice(0, 10)
        .map((c) => c.key),
      words,
    ).toContain(key);
});

test("Text has a block that checks for a text inside another", () => {
  expect(found("includes").map((c) => c.key)).toContain("builtin:contains:text");
  const block = added("builtin:contains:text");
  expect([shown(block, 0), shown(block, 1)]).toEqual(["Hello!", "ell"]);
  expect(found("trim")[0]!.label).toBe("trim ()");
});

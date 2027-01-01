import { b } from "@sprocket/lang";
import { beforeAll, expect, test } from "vite-plus/test";
import { registerBlocks } from "../src/blocks/definitions.ts";
import { withoutUndrawable } from "../src/blocks/looseBlocks.ts";
import { programToState, stateToProgram, type BlockState } from "../src/blocks/serialize.ts";
import { fromFile, toFile } from "../src/project/files.ts";
import { createNode } from "../src/project/model.ts";
import { oneScene } from "./project.ts";

beforeAll(() => registerBlocks());

const program = b.program({ scripts: [b.onStart([b.do(b.call("print", b.text("hi")))])] });
const loose: BlockState = {
  type: "sp_call_statement",
  id: "alone",
  x: 300,
  y: 120,
  extraState: { name: "print" },
  inputs: { ARG0: { shadow: { type: "sp_text", fields: { TEXT: "bye" } } } },
};

function canvasWith(...blocks: BlockState[]) {
  const state = programToState(program, {});
  return { ...state, blocks: { languageVersion: 0, blocks: [...state.blocks!.blocks, ...blocks] } };
}

test("a block under no event is saved with its place, and isn't code", () => {
  const read = stateToProgram(canvasWith(loose));
  expect(read.program.scripts).toHaveLength(1);
  expect(JSON.stringify(read.program)).not.toContain("bye");
  const again = programToState(read.program, read.layout).blocks!.blocks;
  expect(again.at(-1)).toMatchObject(loose);
  expect(stateToProgram({ blocks: { languageVersion: 0, blocks: again } }).layout).toEqual(
    read.layout,
  );
});

test("it's still there after the project is saved to a file and opened", () => {
  const { program: code, layout } = stateToProgram(canvasWith(loose));
  const project = {
    ...oneScene(createNode("Container", "App")),
    files: [{ id: "f", name: "F", program: code, layout }],
  };
  expect(JSON.stringify(fromFile(toFile(project), "a.sprocket").project.files)).toContain("bye");
});

test("one from an extension that isn't here is kept apart, so the canvas still loads", () => {
  const gone: BlockState = { type: "ext:gone.away:thing", id: "gone", x: 1, y: 2 };
  const { program: code, layout } = stateToProgram(canvasWith(loose, { ...gone, type: "gone_x" }));
  const { state, apart } = withoutUndrawable(programToState(code, layout), layout);
  expect(state.blocks!.blocks.map((block) => block.id)).not.toContain("gone");
  expect(state.blocks!.blocks.map((block) => block.id)).toContain("alone");
  expect(apart).toEqual({ gone: layout.gone });
});

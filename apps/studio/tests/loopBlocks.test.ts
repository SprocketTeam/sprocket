import * as Blockly from "blockly/core";
import { b, check, type Stmt } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { fitForevers, registerBlocks } from "../src/blocks/definitions.ts";
import { programToState, stateToProgram, type WorkspaceState } from "../src/blocks/serialize.ts";
import { completionsAt, rank, type Point } from "../src/blocks/completion.ts";

registerBlocks();

function canvasOf(...body: Stmt[]) {
  const program = b.program({ scripts: [b.onStart(body)] });
  const canvas = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(programToState(program, {}), canvas);
  const read = () =>
    stateToProgram(Blockly.serialization.workspaces.save(canvas) as WorkspaceState, program)
      .program;
  return { program, canvas, read };
}

describe("loop blocks", () => {
  test("count, break and continue come back the same", () => {
    const { program, read } = canvasOf(
      b.count("i", b.num(1), "to", b.num(5), [b.if(b.bool(true), [b.continue()]), b.break()]),
    );
    expect(read().scripts).toEqual(program.scripts);
  });

  test("blocks after a forever that can end are kept", () => {
    const { program, read } = canvasOf(
      b.forever([b.break()]),
      b.do(b.call("print", b.text("done"))),
    );
    expect(read().scripts).toEqual(program.scripts);
  });

  test("a forever takes blocks under it only while a break can end it", () => {
    const { canvas } = canvasOf(b.forever([b.break()]));
    const [loop] = canvas.getBlocksByType("sp_forever");
    expect(loop!.nextConnection).not.toBeNull();
    canvas.getBlocksByType("sp_break")[0]!.dispose();
    fitForevers(canvas.getAllBlocks(false));
    expect(loop!.nextConnection).toBeNull();
  });

  test("a break in an inner loop doesn't end the forever", () => {
    const { canvas } = canvasOf(b.forever([b.repeat(b.num(2), [b.break()])]));
    fitForevers(canvas.getAllBlocks(false));
    expect(canvas.getBlocksByType("sp_forever")[0]!.nextConnection).toBeNull();
  });

  test("search finds them", () => {
    const say = b.do(b.call("print", b.text("hi")));
    const program = b.program({ scripts: [b.onStart([say])] });
    const point = { kind: "statement", position: `${say.id}:after` } as Point;
    const found = (query: string) =>
      rank(completionsAt(program, check(program), point, { nodes: {} }), query, []).map(
        (c) => c.block?.type,
      );
    expect(found("count")).toContain("sp_count");
    expect(found("url parameter").length).toBeGreaterThan(0);
  });
});

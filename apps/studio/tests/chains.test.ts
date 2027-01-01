import { b, types } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { programToState, stateToProgram } from "../src/blocks/serialize.ts";

const roundTrip = (expr: ReturnType<typeof b.num>) => {
  const program = b.program({ scripts: [b.onStart([b.let("x", expr)])] });
  const state = programToState(program);
  const read = stateToProgram(state, program).program;
  return { state, program, read };
};

const printed = (state: ReturnType<typeof programToState>) =>
  state.blocks!.blocks[0]!.next!.block!.inputs!.VALUE!.block!;

describe("math chains", () => {
  test("a left-to-right sum is one block with three terms", () => {
    const { state, program, read } = roundTrip(b.op(b.op(b.v("a"), "+", b.num(1)), "-", b.v("c")));
    expect(printed(state)).toMatchObject({
      type: "sp_binary",
      fields: { OP: "+", OP2: "-" },
      extraState: { terms: 3 },
    });
    expect(read).toEqual(program);
  });

  test("multiplication inside a sum stays in the chain, a sum inside a product doesn't", () => {
    const inChain = roundTrip(b.op(b.v("a"), "+", b.op(b.v("b"), "*", b.v("c"))));
    expect(printed(inChain.state).extraState).toMatchObject({ terms: 3 });
    expect(inChain.read).toEqual(inChain.program);

    const nested = roundTrip(b.op(b.op(b.v("a"), "+", b.v("b")), "*", b.v("c")));
    expect(printed(nested.state).extraState).toBeUndefined();
    expect(nested.read).toEqual(nested.program);
  });

  test("a comparison never chains", () => {
    const { state, read, program } = roundTrip(b.op(b.op(b.v("a"), "+", b.num(1)), "<", b.num(5)));
    expect(printed(state)).toMatchObject({ fields: { OP: "<" } });
    expect(printed(state).extraState).toBeUndefined();
    expect(read).toEqual(program);
  });
});

describe("script variables", () => {
  test("globals are square let blocks on the canvas and read back", () => {
    const program = b.program({ globals: [b.let("score", b.num(0), types.number)] });
    const state = programToState(program);
    expect(state.blocks!.blocks[0]).toMatchObject({ type: "sp_global", fields: { NAME: "score" } });
    expect(stateToProgram(state, program).program).toEqual(program);
  });
});

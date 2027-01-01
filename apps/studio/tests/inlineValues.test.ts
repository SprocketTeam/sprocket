import { b, types, type Snapshot } from "@sprocket/lang";
import { expect, test } from "vite-plus/test";
import { inlineText } from "../src/blocks/inlineValues.ts";
import { inlineValues } from "../src/project/inlineValues.ts";

test("each block down to the pause shows the variables it uses itself, locals first", () => {
  const make = b.let("bonus", b.num(5), types.number);
  const bump = b.set("score", b.op(b.v("score"), "+", b.v("bonus")));
  const loop = b.repeat(b.v("lives"), [bump]);
  const after = b.set("lives", b.num(0));
  const other = b.set("score", b.num(9));
  const program = b.program({
    globals: [b.let("score", b.num(1)), b.let("lives", b.num(3))],
    scripts: [b.onStart([make, loop, after]), b.onStart([other])],
  });
  const snapshot: Snapshot = {
    time: 0,
    globals: { score: 1, lives: 3 },
    tasks: [
      { scriptId: "s", paused: true, frames: [{ name: "script", locals: { bonus: 5, lives: 2 } }] },
    ],
  };
  expect([...inlineValues(program, snapshot, bump.id)]).toEqual([
    [make.id, [["bonus", 5]]],
    [loop.id, [["lives", 2]]],
    [
      bump.id,
      [
        ["score", 1],
        ["bonus", 5],
      ],
    ],
  ]);
  expect(inlineValues(program, snapshot, "gone").size).toBe(0);
  expect(inlineText([["name", "x".repeat(60)]])).toBe(`name = "${"x".repeat(39)}…`);
});

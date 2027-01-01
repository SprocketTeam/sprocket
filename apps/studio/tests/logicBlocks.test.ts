import { b, check, types, type Expr } from "@sprocket/lang";
import * as Blockly from "blockly/core";
import { beforeAll, expect, test } from "vite-plus/test";
import { completionsAt, rank, slotWantsBoolean, type Point } from "../src/blocks/completion.ts";
import {
  binaryShape,
  registerBlocks,
  SHAPE,
  slotTakesBoolean,
  valueLogic,
} from "../src/blocks/definitions.ts";
import { exprBlock, readExpr } from "../src/blocks/serialize.ts";

beforeAll(() => {
  registerBlocks();
  // A slot's own events draw it, and nothing is drawn here.
  Blockly.Events.disable();
  return () => Blockly.Events.enable();
});

const load = (expr: Expr) =>
  Blockly.serialization.blocks.append(
    exprBlock(expr) as Blockly.serialization.blocks.State,
    new Blockly.Workspace(),
  );
const or = (left: Expr, right: Expr) => b.op(left, "or", right);

test("an empty or is the boolean one, and text makes it and its slots round", () => {
  const empty = load(or(b.hole(), b.hole()));
  expect(binaryShape(empty)).toBe(SHAPE.hexagon);
  expect(slotTakesBoolean(empty, "LEFT")).toBe(true);

  const text = load(or(b.hole(), b.text("")));
  expect(binaryShape(text)).toBe(SHAPE.round);
  expect(slotTakesBoolean(text, "LEFT")).toBe(false);
  text.setFieldValue("and", "OP");
  expect(text.getOutputShape()).toBe(SHAPE.round);
});

test("what the check found out decides for a variable, until it's taken out", () => {
  const block = load(or(b.v("name"), b.hole()));
  expect(binaryShape(block)).toBe(SHAPE.hexagon);
  valueLogic.set(block, true);
  expect(binaryShape(block)).toBe(SHAPE.round);
  block.getInputTargetBlock("LEFT")!.dispose(false);
  expect(binaryShape(block)).toBe(SHAPE.hexagon);
});

test("a chain is one block, and reads back the same", () => {
  const chain = or(or(b.v("a"), b.v("b")), b.text("c"));
  const state = exprBlock(chain);
  expect(state.extraState).toMatchObject({ terms: 3 });
  expect(readExpr(state)).toMatchObject({
    op: "or",
    left: { op: "or", left: { name: "a" }, right: { name: "b" } },
    right: { value: "c" },
  });
});

const program = (value: Expr) =>
  b.program({ scripts: [b.onStart([b.let("name", b.text("Ana")), b.let("x", value)])] });

test("an empty slot beside a text wants text, and one in a condition wants true or false", () => {
  const beside = or(b.v("name"), b.hole());
  const made = program(beside);
  const checked = check(made);
  expect(slotWantsBoolean(made, checked, beside.id, "RIGHT")).toBe(false);
  const point = { kind: "value", parentId: beside.id, input: "RIGHT" } as Point;
  expect(completionsAt(made, checked, point).heading).toBe("Needs text");

  const condition = or(b.hole(), b.hole());
  const held = b.program({ scripts: [b.onStart([b.if(condition, [])])] });
  expect(slotWantsBoolean(held, check(held), condition.id, "LEFT")).toBe(true);
});

test("typing it whole finds it", () => {
  const value = b.hole();
  const holder = b.let("x", value, types.text);
  const made = b.program({ scripts: [b.onStart([b.let("name", b.text("Ana")), holder])] });
  const point = { kind: "value", parentId: holder.id, input: "VALUE" } as Point;
  const found = (query: string) => rank(completionsAt(made, check(made), point), query, []);
  for (const query of ['name or ""', 'name || ""'])
    expect(found(query)[0]?.block).toMatchObject({
      type: "sp_binary",
      fields: { OP: "or" },
      inputs: { LEFT: { block: { type: "sp_var" } }, RIGHT: { shadow: { type: "sp_text" } } },
    });
  expect(found("or").map((c) => c.label)).toContain("() or ()");
});

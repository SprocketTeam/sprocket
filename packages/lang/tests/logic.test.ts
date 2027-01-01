import { describe, expect, test } from "vite-plus/test";
import {
  b,
  check,
  parseTypeScript,
  printPython,
  printTypeScript,
  Runtime,
  types,
  type Expr,
} from "../src/index.ts";

const shown = (value: Expr) => b.program({ scripts: [b.onStart([b.let("x", value)])] });
const typeOf = (value: Expr) => check(shown(value)).types.get(value.id);
const problems = (value: Expr) => check(shown(value)).diagnostics.map((d) => d.message);
const or = (left: Expr, right: Expr) => b.op(left, "or", right);
const and = (left: Expr, right: Expr) => b.op(left, "and", right);
const value = async (expr: Expr) => {
  const report = await new Runtime(b.program({})).report(expr);
  return report.ok ? report.value : report.message;
};
const list = (...items: number[]) => b.list(types.number, ...items.map((n) => b.num(n)));

function readBack(code: string) {
  const read = parseTypeScript(code);
  if (read.problem) throw new Error(read.problem.message);
  expect(check(read.program).diagnostics).toEqual([]);
  expect(printTypeScript(read.program).code).toBe(code);
  return read.program;
}

describe("and and or", () => {
  test("two values of one type give that type", () => {
    expect(typeOf(or(b.bool(true), b.bool(false)))).toEqual(types.boolean);
    expect(typeOf(or(b.text("a"), b.text("b")))).toEqual(types.text);
    expect(typeOf(and(b.num(1), b.num(2)))).toEqual(types.number);
    expect(typeOf(or(list(1), list()))).toEqual(types.list(types.number));
    expect(typeOf(or(b.list(types.any), list(1)))).toEqual(types.list(types.number));
    expect(typeOf(or(or(b.text("a"), b.text("b")), b.text("c")))).toEqual(types.text);
  });

  test("two types are a problem that names them, and a condition is still true or false", () => {
    expect(problems(or(b.text("a"), b.num(1)))).toEqual([
      '"or" needs two values of the same type, but got a text and a number.',
    ]);
    expect(problems(and(b.bool(true), b.text("a")))).toHaveLength(1);
    const condition = b.program({
      scripts: [b.onStart([b.if(or(b.text("a"), b.text("b")), [])])],
    });
    expect(check(condition).diagnostics.map((d) => d.message)).toEqual([
      expect.stringContaining("needs a boolean, but this is a text"),
    ]);
  });

  test("gives one of the values, by what JavaScript counts as true", async () => {
    expect(await value(or(b.text(""), b.text("b")))).toBe("b");
    expect(await value(or(b.text("a"), b.text("b")))).toBe("a");
    expect(await value(and(b.text(""), b.text("b")))).toBe("");
    expect(await value(and(b.num(2), b.num(3)))).toBe(3);
    expect(await value(or(b.op(b.num(0), "/", b.num(0)), b.num(3)))).toBe(3);
    expect(await value(or(list(), list(1)))).toEqual([]);
    expect(await value(and(list(), list(1)))).toEqual([1]);
    expect(await value(or(b.bool(false), b.bool(false)))).toBe(false);
  });

  test("the second value isn't worked out when the first decides", async () => {
    const asked: string[] = [];
    const ask = (question: string) => {
      asked.push(question);
      return { answer: () => "typed", cancel: () => {} };
    };
    const report = (expr: Expr) => new Runtime(b.program({})).report(expr, { questions: { ask } });
    const question = () => b.call("ask", b.text("Name?"));
    expect(await report(or(b.text("a"), question()))).toEqual({ ok: true, value: "a" });
    expect(await report(and(b.text(""), question()))).toEqual({ ok: true, value: "" });
    expect(asked).toEqual([]);
    expect(await report(or(question(), b.text("a")))).toEqual({ ok: true, value: "typed" });
    expect(asked).toHaveLength(1);
  });

  test("TypeScript reads back the same, with chains and brackets", () => {
    readBack(
      [
        'import { onStart } from "@sprocket/runtime";',
        "",
        "onStart(async () => {",
        '  let a = "";',
        '  let b = "x";',
        '  console.log(a || b || "c");',
        '  console.log(a || b && "c");',
        '  console.log((a || b) && "c");',
        '  console.log(a || (b || "c"));',
        "  let n: number[] = [];",
        "  let m = n || [];",
        "  m.push(1);",
        "});",
        "",
      ].join("\n"),
    );
  });

  test("Python prints lists so an empty one still counts as true", () => {
    expect(printPython(shown(or(b.text("a"), b.text("b")))).code).toContain('"a" or "b"');
    const code = printPython(shown(or(list(), list(1)))).code;
    expect(code).toContain("([[]] or [[1]])[0]");
  });
});

import { expect, test } from "vite-plus/test";
import { parseTypeScript } from "../src/typescript/parse.ts";
import { printTypeScript } from "../src/typescript/print.ts";
import { printPython } from "../src/python/print.ts";
import { Runtime } from "../src/interpreter.ts";

const code = `onStart(async () => {
  console.log(String(Math.abs(-3)));
  console.log(String(Math.min(2, 5)));
  console.log(String(Math.max(2, 5)));
  console.log(String(Math.sqrt(9)));
  console.log(String(Math.sin(0)));
  console.log(String(Math.cos(0)));
});`;

test("Math functions parse, run, and print the same", () => {
  const read = parseTypeScript(code);
  if (read.problem) throw new Error(read.problem.message);
  const { program } = read;
  const lines: string[] = [];
  const runtime = new Runtime(program, { print: (text) => lines.push(text) });
  runtime.start();
  runtime.tick(1 / 60);
  expect(lines).toEqual(["3", "2", "5", "3", "0", "1"]);
  expect(printTypeScript(program).code).toContain("Math.max(2, 5)");
  expect(printPython(program).code).toContain("math.sqrt(9)");
});

test("a function of your own can still be called max", () => {
  const own = parseTypeScript(`function max(a: number): number {
  return a;
}`);
  expect(own.problem).toBeUndefined();
});

test("Boolean(x) parses, runs, and prints the same", () => {
  const read = parseTypeScript(`onStart(async () => {
  console.log(String(Boolean(0)));
  console.log(String(Boolean("false")));
});`);
  if (read.problem) throw new Error(read.problem.message);
  const lines: string[] = [];
  const runtime = new Runtime(read.program, { print: (text) => lines.push(text) });
  runtime.start();
  runtime.tick(1 / 60);
  expect(lines).toEqual(["false", "true"]);
  expect(printTypeScript(read.program).code).toContain('Boolean("false")');
  expect(printPython(read.program).code).toContain('bool("false")');
});

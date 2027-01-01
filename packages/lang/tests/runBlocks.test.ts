import { expect, it } from "vite-plus/test";
import { b } from "../src/build.ts";
import { Runtime } from "../src/interpreter.ts";

it("runs some blocks beside a running script, and their error ends only them", async () => {
  const lines: string[] = [];
  const program = b.program({
    globals: [b.let("score", b.num(1))],
    scripts: [b.onStart([b.forever([b.do(b.call("wait", b.num(1)))])])],
  });
  const runtime = new Runtime(program, { print: (text) => lines.push(text) });
  runtime.start();
  runtime.tick(0);
  const say = b.do(b.call("print", b.call("toText", b.v("score"))));
  const off = { ...b.set("score", b.num(9)), disabled: true as const };
  const add = b.set("score", b.op(b.v("score"), "+", b.num(1)));
  expect(await runtime.runBlocks([add, off, say])).toEqual({ ok: true, value: undefined });
  expect(lines).toEqual(["2"]);
  const gone = b.do(b.call("print", b.v("local")));
  expect(await runtime.runBlocks([gone])).toMatchObject({ ok: false });
  expect(runtime.errors).toEqual([]);
  expect(runtime.busy).toBe(true);
});

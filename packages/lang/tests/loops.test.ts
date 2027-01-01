import { describe, expect, test } from "vite-plus/test";
import {
  b,
  check,
  parseTypeScript,
  printPython,
  printTypeScript,
  Runtime,
  types,
  type Program,
} from "../src/index.ts";

function parsed(text: string): Program {
  const result = parseTypeScript(text);
  if (result.problem) throw new Error(result.problem.message);
  return result.program;
}

const start = (body: string) => `onStart(async () => {\n${body}\n});\n`;
const problem = (body: string) => parseTypeScript(start(body)).problem?.message;

function output(program: Program, frames = 0) {
  expect(check(program).diagnostics).toEqual([]);
  const lines: string[] = [];
  const runtime = new Runtime(program, { print: (text) => lines.push(text) });
  runtime.start();
  for (let i = 0; i <= frames; i++) runtime.tick(1 / 60);
  expect(runtime.errors).toEqual([]);
  return lines;
}

const reprints = (text: string) => {
  const program = parsed(text);
  const code = printTypeScript(program).code;
  expect(printTypeScript(parsed(code)).code).toBe(code);
  return code;
};

describe("counting", () => {
  test.each([
    ["let i = 1; i <= 3; i++", "to", ["1", "2", "3"]],
    ["let i = 0; i < 3; i++", "until", ["0", "1", "2"]],
    ["let i = 3; i >= 1; i--", "down", ["3", "2", "1"]],
    ["let i = 3; i <= 1; i += 1", "to", []],
  ])("for (%s)", (head, mode, lines) => {
    const text = start(`  for (${head}) {\n    console.log(String(i));\n  }`);
    const program = parsed(text);
    expect(program.scripts[0]!.body[0]).toMatchObject({ kind: "count", item: "i", mode });
    expect(output(program)).toEqual(lines);
    reprints(text);
  });

  test("a counter nothing reads is a repeat", () => {
    const program = parsed(start("  for (let i = 0; i < 3; i++) {\n    console.log('x');\n  }"));
    expect(program.scripts[0]!.body[0]!.kind).toBe("repeat");
  });

  test("a repeat inside takes another counter", () => {
    const program = b.program({
      scripts: [
        b.onStart([
          b.count("i", b.num(1), "to", b.num(2), [
            b.repeat(b.num(2), [b.do(b.call("print", b.call("toText", b.v("i"))))]),
          ]),
        ]),
      ],
    });
    const { code } = printTypeScript(program);
    expect(code).toContain("for (let j = 0; j < 2; j++)");
    expect(output(parsed(code))).toEqual(["1", "1", "2", "2"]);
  });

  test("the counter can't be set, and other steps are a problem", () => {
    expect(
      check(parsed(start("  for (let i = 1; i <= 3; i++) {\n    i = 5;\n  }"))).diagnostics[0]
        ?.message,
    ).toBe("`i` is a loop's own variable and can't be changed.");
    expect(problem("  for (let i = 0; i < 9; i += 2) {}")).toMatch(/counting loops are/);
    expect(problem("  for (let i = 0; i < 9; i--) {}")).toMatch(/counting loops are/);
  });

  test("Python counts with range", () => {
    const python = (mode: "to" | "until" | "down") =>
      printPython(
        b.program({
          scripts: [b.onStart([b.count("i", b.num(3), mode, b.num(9), [b.break()])])],
        }),
      ).code;
    expect(python("to")).toContain("for i in range(3, 10):");
    expect(python("until")).toContain("for i in range(3, 9):");
    expect(python("down")).toContain("for i in range(3, 8, -1):");
  });
});

describe("break and continue", () => {
  test("end the nearest loop, or skip to its next round", () => {
    const program = parsed(
      start(`  for (let i = 1; i <= 3; i++) {
    for (const n of [1, 2, 3, 4]) {
      if (n === 2) {
        continue;
      }
      if (n === 4) {
        break;
      }
      console.log(String(i * 10 + n));
    }
  }
  while (true) {
    break;
  }
  console.log("done");`),
    );
    expect(output(program)).toEqual(["11", "13", "21", "23", "31", "33", "done"]);
  });

  test("a forever ends with break, and goes on to what's after it", () => {
    const text = start(`  let n = 0;
  while (true) {
    n = n + 1;
    if (n === 2) {
      await nextFrame();
      continue;
    }
    if (n > 3) {
      break;
    }
    console.log(String(n));
    await nextFrame();
  }
  console.log("done");`);
    const program = parsed(text);
    expect(program.scripts[0]!.body[1]!.kind).toBe("forever");
    expect(output(program, 6)).toEqual(["1", "3", "done"]);
    expect(reprints(text)).toBe(printTypeScript(program).code);
    expect(printTypeScript(program).code.match(/await nextFrame/g)).toHaveLength(2);
  });

  test("continue in a forever has to wait for a frame", () => {
    expect(problem("  while (true) {\n    continue;\n    await nextFrame();\n  }")).toMatch(
      /never pauses/,
    );
  });

  test("only work inside a loop", () => {
    const message = (body: string) => check(parsed(start(body))).diagnostics[0]?.message;
    expect(message("  break;")).toBe('"break" only works inside a loop.');
    expect(message("  if (true) {\n    continue;\n  }")).toBe(
      '"continue" only works inside a loop.',
    );
  });

  test("a function whose forever can break needs a return after it", () => {
    const fn = (body: Parameters<typeof b.forever>[0]) =>
      check(b.program({ functions: [b.fn("f", {}, types.number, [b.forever(body)])] })).diagnostics;
    expect(fn([])).toEqual([]);
    expect(fn([b.if(b.bool(true), [b.break()])])[0]?.message).toMatch(/can finish without/);
    expect(fn([b.repeat(b.num(1), [b.break()])])).toEqual([]);
  });
});

test("nextFrame waits a frame anywhere", () => {
  const text = start(`  console.log("a");
  await nextFrame();
  console.log("b");`);
  expect(output(parsed(text), 0)).toEqual(["a"]);
  expect(output(parsed(text), 2)).toEqual(["a", "b"]);
  expect(problem("  nextFrame();")).toMatch(/add `await`/);
});

test("text functions", () => {
  const text = start(`  let line = "  Ada, Grace  ";
  let names = line.trim().split(", ");
  console.log(names.join("+").toUpperCase());
  console.log(names[1].slice(0, 2).toLowerCase());
  console.log("a.b.c".replaceAll(".", "$&"));
  console.log(String("robot".includes("bot")) + String("robot".indexOf("bot")));
  console.log(String(names.indexOf("Grace")) + String(names.indexOf("Alan")));`);
  expect(output(parsed(text))).toEqual(["ADA+GRACE", "gr", "a$&b$&c", "true2", "1-1"]);
  reprints(text);
  const wrong = (code: string) => check(parsed(start(`  console.log(${code});`))).diagnostics;
  expect(wrong('"a".includes(1)')[0]?.message).toMatch(/expects a text/);
  expect(wrong('[1, 2].join(" ")')[0]?.message).toMatch(/joins a list of text/);
});

test("the clock is the time in seconds", () => {
  const text = start(
    "  let began = Date.now() / 1000;\n  console.log(String(Date.now() / 1000 - began < 5));",
  );
  expect(output(parsed(text))).toEqual(["true"]);
  reprints(text);
});

test("this.name can't be read where a loop's variable hides it", () => {
  const result = parseTypeScript(`export default class Player extends Sprite {
  kind = "x";

  start() {
    for (const kind of ["a", "x"]) {
      console.log(this.kind);
    }
  }
}
`);
  expect(result.problem?.message).toMatch(/`kind` is also a variable or input here/);
});

test("a `/** */` comment above a variable is its note", () => {
  const program = parsed("/** How fast it goes. */\nlet speed = 3;\n");
  expect(Object.values(program.notes ?? {})).toEqual(["How fast it goes."]);
});

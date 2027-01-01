import { describe, expect, test } from "vite-plus/test";
import {
  b,
  check,
  printTypeScript,
  parseExpressionText,
  ProgramHasErrors,
  Runtime,
  StepBudget,
  types,
  type Program,
} from "../src/index.ts";
import { crewProgram } from "./crew.ts";

function run(program: Program, ticks = 1, dt = 1 / 60) {
  const output: string[] = [];
  const runtime = new Runtime(program, { print: (text) => output.push(text) });
  runtime.start();
  for (let i = 0; i < ticks; i++) runtime.tick(dt);
  return { output, runtime };
}

describe("Runtime", () => {
  test("runs the Crew program", () => {
    const { output, runtime } = run(crewProgram());
    expect(output).toEqual(["Run: 3", "Read: 0"]);
    expect(runtime.state).toBe("finished");
    expect(runtime.errors).toEqual([]);
  });

  test("refuses to run a program with errors", () => {
    const runtime = new Runtime(b.program({ scripts: [b.onStart([b.set("missing", b.num(1))])] }));
    expect(() => runtime.start()).toThrow(ProgramHasErrors);
  });

  test("interleaves scripts that wait", () => {
    const say = (text: string) => b.do(b.call("print", b.text(text)));
    const program = b.program({
      scripts: [
        b.onStart([say("a1"), b.do(b.call("wait", b.num(1))), say("a2")]),
        b.onStart([say("b1"), b.do(b.call("wait", b.num(0.5))), say("b2")]),
      ],
    });
    const { output, runtime } = run(program, 31);
    expect(output).toEqual(["a1", "b1", "b2"]);
    for (let i = 0; i < 30; i++) runtime.tick(1 / 60);
    expect(output).toEqual(["a1", "b1", "b2", "a2"]);
    expect(runtime.state).toBe("finished");
  });

  test("forever pauses every frame", () => {
    const program = b.program({
      globals: [b.let("frames", b.num(0))],
      scripts: [b.onStart([b.forever([b.set("frames", b.op(b.v("frames"), "+", b.num(1)))])])],
    });
    const { runtime } = run(program, 5);
    expect(runtime.inspect().globals).toEqual({ frames: 5 });
    expect(runtime.state).toBe("running");
  });

  test("runs bitwise operators", () => {
    const show = (e: ReturnType<typeof b.num>) => b.do(b.call("print", b.call("toText", e)));
    const { output } = run(
      b.program({
        scripts: [
          b.onStart([
            show(b.op(b.num(12), "&", b.num(10))),
            show(b.op(b.num(12), "|", b.num(10))),
            show(b.op(b.num(12), "^", b.num(10))),
            show(b.op(b.num(1), "<<", b.num(5))),
            show(b.op(b.num(-16), ">>", b.num(2))),
          ]),
        ],
      }),
    );
    expect(output).toEqual(["8", "14", "6", "32", "-4"]);
  });

  test("floor rounds down where round goes to the nearest", () => {
    const show = (e: ReturnType<typeof b.num>) => b.do(b.call("print", b.call("toText", e)));
    const { output } = run(
      b.program({
        scripts: [
          b.onStart([
            show(b.call("round", b.num(0.5))),
            show(b.call("floor", b.num(0.5))),
            show(b.call("floor", b.num(-0.5))),
          ]),
        ],
      }),
    );
    expect(output).toEqual(["1", "0", "-1"]);
  });

  test("stops endless recursion with an explanation", () => {
    const call = b.call("forever");
    const program = b.program({
      functions: [b.fn("forever", {}, types.void, [b.do(call)])],
      scripts: [b.onStart([b.do(b.call("forever"))])],
    });
    const { runtime } = run(program);
    expect(runtime.errors).toHaveLength(1);
    expect(runtime.errors[0]!.message).toMatch(/called itself/);
    expect(runtime.errors[0]!.nodeId).toBe(call.id);
  });

  function sumTo(depth: number) {
    const n = b.v("n");
    return b.program({
      functions: [
        b.fn("sum", { n: types.number }, types.number, [
          b.if(b.op(n, "<=", b.num(0)), [b.return(b.num(0))]),
          b.return(b.op(n, "+", b.call("sum", b.op(n, "-", b.num(1))))),
        ]),
      ],
      scripts: [b.onStart([b.do(b.call("print", b.call("toText", b.call("sum", b.num(depth)))))])],
    });
  }

  test("allows deep recursion that ends", () => {
    const { output, runtime } = run(sumTo(400));
    expect(runtime.errors).toEqual([]);
    expect(output).toEqual(["80200"]);
  });

  test("the call depth limit can be turned off, and running out of stack still stops the script", () => {
    const runtime = new Runtime(sumTo(100_000), { maxCallDepth: Infinity });
    runtime.start();
    runtime.tick(1 / 60);
    expect(runtime.errors).toHaveLength(1);
    expect(runtime.errors[0]!.message).toMatch(/too deep/);
    expect(runtime.errors[0]!.nodeId).not.toBe("");
  });

  test("stops runaway loops with an explanation", () => {
    const loop = b.while(b.bool(true), []);
    const runtime = new Runtime(b.program({ scripts: [b.onStart([loop])] }), {
      maxStepsPerTick: 1000,
    });
    runtime.start();
    runtime.tick(1 / 60);
    expect(runtime.errors).toHaveLength(1);
    expect(runtime.errors[0]!.message).toMatch(/ran 1,000 steps without pausing/);
    expect(runtime.state).toBe("finished");
  });

  test("one frame's step budget is shared by every runtime, and refills each frame", () => {
    const busy = () => b.program({ scripts: [b.onStart([b.forever([b.repeat(b.num(300), [])])])] });
    const budget = new StepBudget(1000);
    const runtimes = [1, 2, 3, 4].map(() => new Runtime(busy(), { budget }));
    for (const runtime of runtimes) runtime.start();
    for (const runtime of runtimes) runtime.tick(1 / 60);
    expect(runtimes.slice(0, 3).map((r) => r.errors)).toEqual([[], [], []]);
    expect(runtimes[3]!.errors).toHaveLength(1);
    expect(runtimes[3]!.errors[0]!.message).toMatch(
      /All the scripts together ran 1,000 steps in one frame/,
    );
    budget.refill();
    for (const runtime of runtimes.slice(0, 3)) runtime.tick(1 / 60);
    expect(runtimes.slice(0, 3).map((r) => r.errors)).toEqual([[], [], []]);
  });

  test("stops a list that grows too long, on the push block", () => {
    const push = b.call("push", b.v("xs"), b.num(1));
    const program = b.program({
      scripts: [
        b.onStart([b.let("xs", b.list(types.number)), b.while(b.bool(true), [b.do(push)])]),
      ],
    });
    const runtime = new Runtime(program, { maxListLength: 50 });
    runtime.start();
    runtime.tick(1 / 60);
    expect(runtime.errors).toEqual([
      {
        nodeId: push.id,
        message:
          "This list grew past 50 items, so the script was stopped. A loop that adds to a list needs a point where it stops adding.",
      },
    ]);
  });

  test("stops text that grows too long, on the join", () => {
    const doubled = b.op(b.v("t"), "+", b.v("t"));
    const program = b.program({
      scripts: [b.onStart([b.let("t", b.text("ab")), b.forever([b.set("t", doubled)])])],
    });
    const { runtime } = run(program, 30);
    expect(runtime.errors).toHaveLength(1);
    expect(runtime.errors[0]!.nodeId).toBe(doubled.id);
    expect(runtime.errors[0]!.message).toMatch(/text grew past 10,000,000 characters/);
  });

  test("list and text limits can be turned off", () => {
    const program = b.program({
      scripts: [
        b.onStart([
          b.let("xs", b.list(types.number)),
          b.let("t", b.text("a")),
          b.repeat(b.num(100), [
            b.do(b.call("push", b.v("xs"), b.num(1))),
            b.set("t", b.op(b.v("t"), "+", b.text("a"))),
          ]),
        ]),
      ],
    });
    const runtime = new Runtime(program, { maxListLength: Infinity, maxTextLength: Infinity });
    runtime.start();
    runtime.tick(1 / 60);
    expect(runtime.errors).toEqual([]);
  });

  test("reports out-of-range positions on the index block", () => {
    const index = b.num(3);
    const program = b.program({
      scripts: [
        b.onStart([
          b.let("xs", b.list(types.number, b.num(1), b.num(2))),
          b.let("x", b.at(b.v("xs"), index)),
        ]),
      ],
    });
    const { runtime } = run(program);
    expect(runtime.errors).toEqual([
      { nodeId: index.id, message: "Tried to use item 3, but the list only has positions 0 to 1." },
    ]);
  });

  test("pauses at breakpoints, steps, and shows locals", () => {
    const first = b.let("total", b.num(0));
    const second = b.set("total", b.op(b.v("total"), "+", b.num(5)));
    const third = b.do(b.call("print", b.call("toText", b.v("total"))));
    const output: string[] = [];
    const runtime = new Runtime(b.program({ scripts: [b.onStart([first, second, third])] }), {
      print: (t) => output.push(t),
    });
    runtime.breakpoints.add(second.id);
    runtime.start();

    runtime.tick(1 / 60);
    expect(runtime.state).toBe("paused");
    expect(runtime.currentNode).toBe(second.id);
    expect(runtime.inspect().tasks[0]!.frames).toEqual([{ name: "script", locals: { total: 0 } }]);

    runtime.step();
    expect(runtime.currentNode).toBe(third.id);
    expect(runtime.inspect().tasks[0]!.frames[0]!.locals).toEqual({ total: 5 });

    runtime.resume();
    expect(output).toEqual(["5"]);
    expect(runtime.state).toBe("finished");
  });

  test("a breakpoint with a condition pauses only when it's true", () => {
    const bump = b.set("count", b.op(b.v("count"), "+", b.num(1)));
    const program = b.program({
      globals: [b.let("count", b.num(0), types.number)],
      scripts: [b.onStart([b.repeat(b.num(5), [bump])])],
    });
    const runtime = new Runtime(program, { print: () => {} });
    for (const text of ["count == 3", "this.count == 3"]) {
      const parsed = parseExpressionText(text, { previous: program });
      expect(parsed.problem).toBeUndefined();
      runtime.breakpoints.add(bump.id);
      runtime.conditions.set(bump.id, parsed.expr!);
      runtime.start();
      runtime.tick(1 / 60);
      expect(runtime.state).toBe("paused");
      expect(runtime.readGlobal("count")).toBe(3);
      runtime.stop();
    }
  });

  test("a logpoint reports its value and carries on, when its condition is true", () => {
    const bump = b.set("count", b.op(b.v("count"), "+", b.num(1)));
    const program = b.program({
      globals: [b.let("count", b.num(0), types.number)],
      scripts: [b.onStart([b.repeat(b.num(4), [bump])])],
    });
    const read = (text: string) => parseExpressionText(text, { previous: program }).expr!;
    const runtime = new Runtime(program, { print: () => {} });
    const seen: unknown[] = [];
    runtime.onLog = (report) => seen.push(report.ok ? report.value : report.message);
    runtime.breakpoints.add(bump.id);
    runtime.logs.set(bump.id, read("count * 10"));
    runtime.conditions.set(bump.id, read("count > 1"));
    runtime.start();
    runtime.tick(1 / 60);
    expect(runtime.state).toBe("finished");
    expect(seen).toEqual([20, 30]);
  });

  test("while paused, an expression is worked out in the chosen frame", () => {
    const inside = b.do(b.call("print", b.v("label")));
    const program = b.program({
      globals: [b.let("count", b.num(3), types.number)],
      functions: [b.fn("announce", { label: types.text }, types.void, [inside])],
      scripts: [b.onStart([b.do(b.call("announce", b.text("hi")))])],
    });
    const read = (text: string) => parseExpressionText(text, { previous: program }).expr!;
    const runtime = new Runtime(program, { print: () => {} });
    expect(runtime.evaluatePaused(read("count"))).toBeUndefined();
    runtime.breakpoints.add(inside.id);
    runtime.start();
    runtime.tick(1 / 60);
    expect(runtime.evaluatePaused(read("count + 1"))).toEqual({ ok: true, value: 4 });
    expect(runtime.evaluatePaused(b.v("label"))).toEqual({ ok: true, value: "hi" });
    expect(runtime.evaluatePaused(b.v("label"), 1)).toEqual({ ok: true, value: undefined });
    expect(runtime.state).toBe("paused");
  });

  test("a condition that isn't one expression is a problem", () => {
    expect(parseExpressionText("count == ", {}).problem).toBeDefined();
    expect(parseExpressionText("a b", {}).problem?.message).toBe("Only one expression goes here.");
  });

  test("shows the call stack inside functions", () => {
    const inside = b.do(b.call("print", b.v("label")));
    const program = b.program({
      functions: [b.fn("announce", { label: types.text }, types.void, [inside])],
      scripts: [b.onStart([b.do(b.call("announce", b.text("hi")))])],
    });
    const runtime = new Runtime(program, { print: () => {} });
    runtime.breakpoints.add(inside.id);
    runtime.start();
    runtime.tick(1 / 60);
    expect(runtime.inspect().tasks[0]!.frames.map((f) => f.name)).toEqual(["script", "announce"]);
    expect(runtime.inspect().tasks[0]!.frames[1]!.locals).toEqual({ label: "hi" });
  });

  test("steps into a function called deep inside an expression", () => {
    const inside = b.return(b.op(b.v("n"), "*", b.num(2)));
    const twice = (n: number) => b.call("double", b.num(n));
    const program = b.program({
      functions: [b.fn("double", { n: types.number }, types.number, [inside])],
      scripts: [
        b.onStart([
          b.do(b.call("print", b.call("toText", b.op(twice(4), "+", b.num(1))))),
          b.if(b.op(b.bool(false), "and", b.op(twice(1), ">", b.num(0))), []),
        ]),
      ],
    });
    const output: string[] = [];
    const runtime = new Runtime(program, { print: (t) => output.push(t) });
    runtime.breakpoints.add(inside.id);
    runtime.start();
    runtime.tick(1 / 60);
    expect(runtime.currentNode).toBe(inside.id);
    expect(runtime.inspect().tasks[0]!.frames[1]!.locals).toEqual({ n: 4 });
    runtime.resume();
    expect(output).toEqual(["9"]);
    expect(runtime.state).toBe("finished");
  });

  test("return exits a script early", () => {
    const say = (text: string) => b.do(b.call("print", b.text(text)));
    const { output } = run(
      b.program({ scripts: [b.onStart([say("before"), b.return(), say("after")])] }),
    );
    expect(output).toEqual(["before"]);
  });
});

describe("optional inputs", () => {
  const add = b.program({
    functions: [
      b.fn("add", { n: types.number }, types.number, [b.return(b.op(b.v("n"), "+", b.v("by")))]),
    ],
  });
  add.functions[0]!.params.push({ name: "by", type: types.number, default: 1 });

  test("use the default when a call leaves them out", () => {
    const toText = (e: ReturnType<typeof b.num>) => b.do(b.call("print", b.call("toText", e)));
    const { output, runtime } = run({
      ...add,
      scripts: [
        b.onStart([toText(b.call("add", b.num(5))), toText(b.call("add", b.num(5), b.num(10)))]),
      ],
    });
    expect(runtime.errors).toEqual([]);
    expect(output).toEqual(["6", "15"]);
  });

  test("still need the required inputs, and allow no extras", () => {
    for (const args of [[], [b.num(1), b.num(2), b.num(3)]]) {
      const program = { ...add, scripts: [b.onStart([b.do(b.call("add", ...args))])] };
      expect(() => new Runtime(program).start()).toThrow(ProgramHasErrors);
    }
  });

  test("must come after the required inputs, with a default of their own type", () => {
    const fn = b.fn("f", {}, types.void, []);
    fn.params.push({ name: "a", type: types.number, default: "x" });
    expect(check(b.program({ functions: [fn] })).diagnostics).toHaveLength(1);
    fn.params.splice(
      0,
      1,
      { name: "a", type: types.number, default: 0 },
      { name: "b", type: types.text },
    );
    expect(check(b.program({ functions: [fn] })).diagnostics).toHaveLength(1);
  });

  test("print as a TypeScript default parameter", () => {
    expect(printTypeScript(add).code).toContain(
      "function add(n: number, by: number = 1): number {",
    );
  });
});

test("if then else picks one value, checks the condition, and prints as ? :", () => {
  const pick = (score: number) =>
    b.conditional(b.op(b.num(score), ">", b.num(5)), b.text("high"), b.text("low"));
  const program = b.program({
    scripts: [
      b.onStart([
        b.do(b.call("print", pick(9))),
        b.do(b.call("print", pick(1))),
        b.let("mixed", b.conditional(b.bool(true), b.num(1), b.text("one"))),
      ]),
    ],
  });
  expect(check(program).diagnostics).toEqual([]);
  expect(run(program).output).toEqual(["high", "low"]);
  expect(printTypeScript(program).code).toContain('console.log(9 > 5 ? "high" : "low");');
  expect(printTypeScript(program).code).toContain('let mixed = true ? 1 : "one";');
  const notBoolean = b.program({
    scripts: [
      b.onStart([b.do(b.call("print", b.conditional(b.num(1), b.text("a"), b.text("b"))))]),
    ],
  });
  expect(check(notBoolean).diagnostics[0]?.message).toContain('"if then else" needs');
});

test("keyDown asks the host whether a key is held", () => {
  const output: string[] = [];
  const held = new Set(["Space"]);
  const ask = (key: string) =>
    b.do(b.call("print", b.call("toText", b.call("keyDown", b.text(key)))));
  const runtime = new Runtime(b.program({ scripts: [b.onStart([ask("Space"), ask("A")])] }), {
    print: (t) => output.push(t),
    keyDown: (key) => held.has(key),
  });
  runtime.start();
  runtime.tick(1 / 60);
  expect(output).toEqual(["true", "false"]);
});

test("screenWidth and screenHeight report the host's screen, 480 by 360 without one", () => {
  const read = (screen?: () => { width: number; height: number }) => {
    const output: string[] = [];
    const show = (name: string) => b.do(b.call("print", b.call("toText", b.call(name))));
    const runtime = new Runtime(
      b.program({ scripts: [b.onStart([show("screenWidth"), show("screenHeight")])] }),
      { print: (t) => output.push(t), ...(screen && { screen }) },
    );
    runtime.start();
    runtime.tick(1 / 60);
    return output;
  };
  expect(read(() => ({ width: 640, height: 200 }))).toEqual(["640", "200"]);
  expect(read()).toEqual(["480", "360"]);
});

test("change scene goes to the name its expression makes, and sceneName reads the host's", () => {
  const went: string[] = [];
  const output: string[] = [];
  const program = b.program({
    globals: [b.let("level", b.num(2))],
    scripts: [
      b.onStart([
        b.do(b.call("print", b.call("sceneName"))),
        b.changeSceneTo(b.op(b.text("Level"), "+", b.call("toText", b.v("level")))),
      ]),
    ],
  });
  const runtime = new Runtime(program, {
    print: (t) => output.push(t),
    scene: {
      info: { nodes: {} },
      get: () => undefined,
      set: () => {},
      changeScene: (name) => went.push(name),
      sceneName: () => "Level1",
    },
  });
  runtime.start();
  runtime.tick(1 / 60);
  expect(went).toEqual(["Level2"]);
  expect(output).toEqual(["Level1"]);

  const bare = new Runtime(
    b.program({ scripts: [b.onStart([b.do(b.call("print", b.call("sceneName")))])] }),
    { print: (t) => output.push(t) },
  );
  bare.start();
  bare.tick(1 / 60);
  expect(output.at(-1)).toBe("");
});

describe("conversions", () => {
  test("toNumber turns true and false into 1 and 0", () => {
    const program = b.program({
      scripts: [
        b.onStart([
          b.do(b.call("print", b.call("toText", b.call("toNumber", b.bool(true))))),
          b.do(b.call("print", b.call("toText", b.call("toNumber", b.bool(false))))),
        ]),
      ],
    });
    expect(check(program).diagnostics).toEqual([]);
    expect(run(program).output).toEqual(["1", "0"]);
  });

  test("toBoolean is false only for 0 and empty text", () => {
    const show = (e: ReturnType<typeof b.num>) =>
      b.do(b.call("print", b.call("toText", b.call("toBoolean", e))));
    const program = b.program({
      scripts: [
        b.onStart(
          [b.num(0), b.text(""), b.num(-1), b.text("false"), b.text("0"), b.text(" ")].map(show),
        ),
      ],
    });
    expect(check(program).diagnostics).toEqual([]);
    expect(run(program).output).toEqual(["false", "false", "true", "true", "true", "true"]);
  });

  test("toBoolean doesn't take a list", () => {
    const list = b.call("toBoolean", b.list(types.number));
    const { diagnostics } = check(
      b.program({ scripts: [b.onStart([b.do(b.call("print", b.call("toText", list)))])] }),
    );
    expect(diagnostics[0]?.message).toContain("`toBoolean` converts a number or text");
  });
});

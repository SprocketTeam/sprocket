import { describe, expect, test } from "vite-plus/test";
import {
  b,
  check,
  printTypeScript,
  registerExtension,
  statusBarItems,
  Runtime,
  unregisterExtension,
  types,
  type Program,
} from "../src/index.ts";

const say = (text: string) => b.do(b.call("print", b.text(text)));
const PACER = "sprocket.pacer";

function start(program: Program) {
  const output: string[] = [];
  const runtime = new Runtime(program, { print: (text) => output.push(text) });
  runtime.start();
  const tick = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) runtime.tick(1 / 60);
  };
  return { output, runtime, tick };
}

describe("when key pressed", () => {
  test("the host fires a key's script", () => {
    const { output, runtime, tick } = start(
      b.program({ scripts: [b.onKey("Mod+S", [say("saved")])] }),
    );
    const [key] = runtime.keys;
    expect(key).toMatchObject({ key: "Mod+S" });
    runtime.fire(key!.scriptId);
    tick(1 / 60);
    expect(output).toEqual(["saved"]);
    expect(runtime.state).toBe("running");
  });

  test("a key that isn't one is a problem", () => {
    for (const key of ["Foo+Bar", "Mod+Shift"]) {
      const program = b.program({ scripts: [b.onKey(key, [])] });
      expect(check(program).diagnostics).toHaveLength(1);
    }
  });

  test("prints onKey", () => {
    const { code } = printTypeScript(b.program({ scripts: [b.onKey("Mod+S", [say("hi")])] }));
    expect(code).toContain('onKey("Mod+S", () => {');
  });
});

describe("hats", () => {
  test("the host fires an extension hat's script", () => {
    registerExtension({
      id: "test.door",
      name: "Door",
      version: "1.0.0",
      publisher: "Test",
      description: "",
      repository: "",
      color: "#000",
      module: "door",
      permissions: ["blocks"],
      contributes: {},
      blocks: [
        {
          opcode: "whenKnocked",
          kind: "hat",
          text: "when knocked",
          icon: "bolt",
          doc: "",
          print: { imports: ["onKnock"], open: "onKnock(() => {", close: "});" },
        },
      ],
      behaviors: {},
    });
    try {
      const { output, runtime, tick } = start(
        b.program({ scripts: [b.onExt("test.door", "whenKnocked", {}, [say("hello")])] }),
      );
      const [hat] = runtime.hats;
      expect(hat).toMatchObject({ extension: "test.door", block: "whenKnocked" });
      runtime.fire(hat!.scriptId);
      tick(1 / 60);
      expect(output).toEqual(["hello"]);
    } finally {
      unregisterExtension("test.door");
    }
  });

  test("a missing extension is a problem, not a crash", () => {
    const program = b.program({ scripts: [b.onStart([b.ext("nobody.nothing", "x")])] });
    expect(check(program).diagnostics[0]?.message).toContain("Add it from Extensions");
  });
});

describe("C-blocks", () => {
  const onA = (body: ReturnType<typeof b.ext>) => b.program({ scripts: [b.onKey("A", [body])] });

  test("debounce runs once, after the last call goes quiet", () => {
    const { output, runtime, tick } = start(
      onA(b.ext(PACER, "debounce", { WAIT: 500 }, [], [say("search")])),
    );
    for (let i = 0; i < 3; i++) {
      runtime.fire(runtime.keys[0]!.scriptId);
      tick(0.2);
    }
    expect(output).toEqual([]);
    tick(0.5);
    expect(output).toEqual(["search"]);
  });

  test("throttle runs at most once per window", () => {
    const { output, runtime, tick } = start(
      onA(b.ext(PACER, "throttle", { WAIT: 1000 }, [], [say("fire")])),
    );
    for (let i = 0; i < 5; i++) {
      runtime.fire(runtime.keys[0]!.scriptId);
      tick(0.3);
    }
    expect(output).toEqual(["fire", "fire"]);
  });

  test("throttle with a catch section runs it each time it skips", () => {
    const program = onA(
      b.ext(PACER, "throttleCatch", { WAIT: 1000 }, [], [say("fire")], [say("wait")]),
    );
    const { output, runtime, tick } = start(program);
    for (let i = 0; i < 5; i++) {
      runtime.fire(runtime.keys[0]!.scriptId);
      tick(0.3);
    }
    expect(output).toEqual(["fire", "wait", "wait", "wait", "fire"]);
    const { code } = printTypeScript(program);
    expect(code).toContain('{ limit: 1, window: 1000, windowType: "sliding" }');
    expect(code).toContain("if (!rateLimiter1.maybeExecute(() => {");
  });

  test("rate limit runs up to the limit in any window", () => {
    const { output, runtime, tick } = start(
      onA(b.ext(PACER, "rateLimit", { LIMIT: 2, WINDOW: 1000 }, [], [say("call")])),
    );
    for (let i = 0; i < 4; i++) {
      runtime.fire(runtime.keys[0]!.scriptId);
      tick(0.1);
    }
    expect(output).toEqual(["call", "call"]);
    tick(1);
    runtime.fire(runtime.keys[0]!.scriptId);
    tick(0.1);
    expect(output).toHaveLength(3);
  });

  test("rate limit with a catch section runs it each time it skips", () => {
    const { output, runtime, tick } = start(
      onA(
        b.ext(
          PACER,
          "rateLimitCatch",
          { LIMIT: 1, WINDOW: 1000 },
          [],
          [say("call")],
          [say("skipped")],
        ),
      ),
    );
    for (let i = 0; i < 3; i++) {
      runtime.fire(runtime.keys[0]!.scriptId);
      tick(0.1);
    }
    expect(output).toEqual(["call", "skipped", "skipped"]);
  });

  test("queue runs every time, spaced apart", () => {
    const { output, runtime, tick } = start(
      onA(b.ext(PACER, "queue", { WAIT: 500 }, [], [say("next")])),
    );
    for (let i = 0; i < 3; i++) runtime.fire(runtime.keys[0]!.scriptId);
    tick(0.1);
    expect(output).toEqual(["next"]);
    tick(0.5);
    expect(output).toHaveLength(2);
    tick(0.5);
    expect(output).toHaveLength(3);
  });

  test("batch runs once per full batch, or after the wait", () => {
    const { output, runtime, tick } = start(
      onA(b.ext(PACER, "batch", { SIZE: 3, WAIT: 1000 }, [], [say("save")])),
    );
    for (let i = 0; i < 4; i++) {
      runtime.fire(runtime.keys[0]!.scriptId);
      tick(0.05);
    }
    expect(output).toEqual(["save"]);
    tick(1.1);
    expect(output).toEqual(["save", "save"]);
  });

  test("the body sees the variables around it", () => {
    const program = b.program({
      scripts: [
        b.onStart([
          b.let("query", b.text("cats")),
          b.ext(PACER, "debounce", { WAIT: 100 }, [], [b.do(b.call("print", b.v("query")))]),
        ]),
      ],
    });
    const { output, tick } = start(program);
    tick(0.2);
    expect(output).toEqual(["cats"]);
  });

  test("can't return from inside", () => {
    const fn = b.fn("f", {}, types.void, [
      b.ext(PACER, "debounce", { WAIT: 100 }, [], [b.return()]),
    ]);
    expect(check(b.program({ functions: [fn] })).diagnostics).toHaveLength(1);
  });

  test("prints TanStack Pacer", () => {
    const { code } = printTypeScript(
      b.program({
        scripts: [
          b.onStart([
            b.ext(PACER, "debounce", { WAIT: 300 }, [], [say("x")]),
            b.ext(PACER, "throttle", { WAIT: 1000 }, [], [say("y")]),
          ]),
        ],
      }),
    );
    expect(code).toContain('import { Debouncer, Throttler } from "@tanstack/pacer";');
    expect(code).toContain(
      "const debouncer1 = new Debouncer((run: () => void) => run(), { wait: 300 });",
    );
    expect(code).toContain("debouncer1.maybeExecute(() => {");
    expect(code).toContain("{ wait: 1000, trailing: false }");
  });

  test("prints the other TanStack Pacer utilities", () => {
    const { code } = printTypeScript(
      b.program({
        scripts: [
          b.onStart([
            b.ext(PACER, "rateLimit", { LIMIT: 3, WINDOW: 1000 }, [], [say("a")]),
            b.ext(PACER, "queue", { WAIT: 100 }, [], [say("b")]),
            b.ext(PACER, "batch", { SIZE: 5, WAIT: 300 }, [], [say("c")]),
          ]),
        ],
      }),
    );
    expect(code).toContain('import { Batcher, Queuer, RateLimiter } from "@tanstack/pacer";');
    expect(code).toContain('{ limit: 3, window: 1000, windowType: "sliding" }');
    expect(code).toContain("queuer1.addItem(() => {");
    expect(code).toContain("{ maxSize: 5, wait: 300 }");
  });

  test("prints a rate limit's catch section as the skipped branch", () => {
    const { code } = printTypeScript(
      b.program({
        scripts: [
          b.onStart([
            b.ext(PACER, "rateLimitCatch", { LIMIT: 1, WINDOW: 500 }, [], [say("a")], [say("b")]),
          ]),
        ],
      }),
    );
    expect(code).toContain("if (!rateLimiter1.maybeExecute(() => {");
    expect(code).toMatch(/console\.log\("a"\);\n\s*\}\)\) \{\n\s*console\.log\("b"\);\n\s*\}/);
  });
});

describe("third-party extensions", () => {
  test("a reporter that settles later pauses its script, and type-checks", () => {
    registerExtension({
      id: "test.echo",
      name: "Echo",
      version: "1.0.0",
      publisher: "Test",
      description: "",
      repository: "",
      color: "#000",
      module: "echo",
      permissions: ["blocks"],
      contributes: {},
      blocks: [
        {
          opcode: "echo",
          kind: "reporter",
          text: "echo [TEXT]",
          icon: "chat",
          doc: "",
          args: { TEXT: { type: types.text } },
          returns: types.text,
          async: true,
          print: { imports: ["echo"], code: "await echo({TEXT})" },
        },
      ],
      behaviors: { echo: { run: ({ args }) => Promise.resolve(`${args[0] as string}!`) } },
    });
    try {
      const program = b.program({
        scripts: [
          b.onStart([b.do(b.call("print", b.extValue("test.echo", "echo", {}, [b.text("hi")])))]),
        ],
      });
      expect(check(program).diagnostics).toEqual([]);
      expect(printTypeScript(program).code).toContain('console.log(await echo("hi"))');
      const bad = b.program({
        scripts: [
          b.onStart([b.do(b.call("print", b.extValue("test.echo", "echo", {}, [b.num(1)])))]),
        ],
      });
      expect(check(bad).diagnostics).toHaveLength(1);
    } finally {
      unregisterExtension("test.echo");
    }
  });
});

describe("status bar items", () => {
  test("sort by priority, per side", () => {
    const base = {
      version: "1.0.0",
      publisher: "Test",
      description: "",
      module: "x",
      permissions: ["statusBar" as const],
      blocks: [],
      behaviors: {},
    };
    const list = [
      {
        ...base,
        id: "test.a",
        name: "A",
        contributes: {
          statusBar: [
            { id: "low", text: "low" },
            { id: "right", text: "r", alignment: "right" as const },
          ],
        },
      },
      {
        ...base,
        id: "test.b",
        name: "B",
        contributes: { statusBar: [{ id: "high", text: "h", priority: 5 }] },
      },
    ];
    expect(statusBarItems(list, "left").map((i) => i.item.id)).toEqual(["high", "low"]);
    expect(statusBarItems(list, "right").map((i) => i.item.id)).toEqual(["right"]);
  });
});

describe("field widgets", () => {
  test("color, angle and slider fields print as plain values", () => {
    registerExtension({
      id: "test.widgets",
      name: "Widgets",
      version: "1.0.0",
      publisher: "Test",
      description: "",
      repository: "",
      color: "#000",
      module: "widgets",
      permissions: ["blocks"],
      contributes: {},
      blocks: [
        {
          opcode: "paint",
          kind: "statement",
          text: "paint [COLOR] turn [ANGLE] amount [LEVEL]",
          icon: "palette",
          doc: "",
          fields: {
            COLOR: { type: "text", default: "#ff0000", widget: "color" },
            ANGLE: { type: "number", default: 90, widget: "angle" },
            LEVEL: { type: "number", default: 5, min: 0, max: 10, step: 1, widget: "slider" },
          },
          print: { imports: ["paint"], code: "paint({COLOR}, {ANGLE}, {LEVEL})" },
        },
      ],
      behaviors: {},
    });
    try {
      const program = b.program({
        scripts: [
          b.onStart([b.ext("test.widgets", "paint", { COLOR: "#00ff00", ANGLE: 45, LEVEL: 7 })]),
        ],
      });
      expect(check(program).diagnostics).toEqual([]);
      expect(printTypeScript(program).code).toContain('paint("#00ff00", 45, 7)');
    } finally {
      unregisterExtension("test.widgets");
    }
  });
});

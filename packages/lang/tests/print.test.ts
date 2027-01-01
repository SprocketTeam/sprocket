import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import { b, parseTypeScript, printTypeScript, types } from "../src/index.ts";
import { crewProgram } from "./crew.ts";

describe("printTypeScript", () => {
  test("prints the Crew program as TypeScript", () => {
    expect(printTypeScript(crewProgram()).code).toBe(`import { onStart } from "@sprocket/runtime";

type Goal = {
  name: string;
  streak: number;
  doneToday: boolean;
};

let goals: Goal[] = [];

function completeGoal(goal: Goal): void {
  if (!goal.doneToday) {
    goal.doneToday = true;
    goal.streak = goal.streak + 1;
  }
}

function describe(goal: Goal): string {
  return goal.name + (": " + String(goal.streak));
}

onStart(async () => {
  goals.push({ name: "Run", streak: 2, doneToday: false });
  goals.push({ name: "Read", streak: 0, doneToday: true });
  for (const goal of goals) {
    completeGoal(goal);
  }
  for (const goal of goals) {
    console.log(describe(goal));
  }
});
`);
  });

  test("maps statements to lines for highlighting", () => {
    const say = b.do(b.call("print", b.text("hi")));
    const script = b.onStart([say]);
    const { code, lines } = printTypeScript(b.program({ scripts: [script] }));
    expect(code.split("\n")[lines.get(say.id)! - 1]).toBe('  console.log("hi");');
    expect(code.split("\n")[lines.get(script.id)! - 1]).toBe("onStart(async () => {");
  });

  test("prints comments, and a function's first comment as its doc comment", () => {
    const fn = b.fn("greet", {}, types.void, [
      b.comment("Says hello."),
      b.comment("Twice\nover"),
      b.do(b.call("print", b.text("hi"))),
    ]);
    const { code } = printTypeScript(b.program({ functions: [fn] }));
    expect(code).toBe(`/** Says hello. */
function greet(): void {
  // Twice
  // over
  console.log("hi");
}
`);
  });

  test("parenthesizes only where precedence requires", () => {
    const program = b.program({
      globals: [
        b.let("a", b.op(b.op(b.num(1), "+", b.num(2)), "*", b.num(3))),
        b.let("c", b.op(b.num(1), "+", b.op(b.num(2), "*", b.num(3)))),
        b.let("d", b.op(b.num(1), "-", b.op(b.num(2), "-", b.num(3)))),
        b.let("e", b.neg(b.neg(b.num(1)))),
      ],
    });
    expect(printTypeScript(program).code).toBe(
      "let a = (1 + 2) * 3;\nlet c = 1 + 2 * 3;\nlet d = 1 - (2 - 3);\nlet e = -(-1);\n",
    );
  });

  test("prints bitwise operators with JavaScript's precedence", () => {
    const program = b.program({
      globals: [
        b.let("a", b.op(b.op(b.num(1), "<<", b.num(4)), "|", b.num(3))),
        b.let("c", b.op(b.op(b.num(6), "|", b.num(1)), "&", b.num(3))),
        b.let("d", b.op(b.op(b.num(1), "+", b.num(1)), "<<", b.num(2))),
      ],
    });
    expect(printTypeScript(program).code).toBe(
      "let a = 1 << 4 | 3;\nlet c = (6 | 1) & 3;\nlet d = 1 + 1 << 2;\n",
    );
  });

  test("declares a let with an empty value without initializing it", () => {
    const program = b.program({
      globals: [b.let("a", b.hole()), b.let("n", b.hole(), types.number)],
      scripts: [b.onStart([b.do(b.call("print", b.hole()))])],
    });
    const { code } = printTypeScript(program);
    expect(code).toContain("let a;\nlet n: number;\n");
    expect(code).toContain("console.log(/* empty */);");
  });

  test("chains else-if and makes pausing code async", () => {
    const program = b.program({
      functions: [b.fn("blink", {}, types.void, [b.do(b.call("wait", b.num(0.5)))])],
      scripts: [
        b.onStart([
          b.forever([
            b.if(
              b.bool(true),
              [b.do(b.call("blink"))],
              [b.if(b.bool(false), [], [b.repeat(b.num(3), [b.repeat(b.num(2), [])])])],
            ),
          ]),
        ]),
      ],
    });
    expect(printTypeScript(program).code)
      .toBe(`import { nextFrame, onStart, wait } from "@sprocket/runtime";

async function blink(): Promise<void> {
  await wait(0.5);
}

onStart(async () => {
  while (true) {
    if (true) {
      await blink();
    } else if (false) {
    } else {
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 2; j++) {}
      }
    }
    await nextFrame();
  }
});
`);
  });

  test("screen size prints as calls imported from the runtime", () => {
    const code = printTypeScript(
      b.program({
        scripts: [
          b.onStart([
            b.do(b.call("print", b.op(b.call("screenWidth"), "*", b.call("screenHeight")))),
          ]),
        ],
      }),
    ).code;
    expect(code).toContain(
      'import { onStart, screenHeight, screenWidth } from "@sprocket/runtime";',
    );
    expect(code).toContain("console.log(screenWidth() * screenHeight());");
  });

  test("output compiles with the TypeScript compiler", () => {
    const dir = mkdtempSync(join(tmpdir(), "sprocket-print-"));
    writeFileSync(join(dir, "main.ts"), printTypeScript(crewProgram()).code);
    writeFileSync(
      join(dir, "runtime.d.ts"),
      `declare module "@sprocket/runtime" {
  export function onStart(script: () => Promise<void>): void;
  export function nextFrame(): Promise<void>;
  export function wait(seconds: number): Promise<void>;
  export function randomInt(min: number, max: number): number;
}
declare const console: { log(...args: unknown[]): void };
`,
    );
    const tsc = join(import.meta.dirname, "../node_modules/.bin/tsc");
    const args = [
      "--noEmit",
      "--strict",
      "--target",
      "es2022",
      "--module",
      "esnext",
      "--lib",
      "es2022",
      "--types",
      "",
      "main.ts",
      "runtime.d.ts",
    ];
    // Run from the temp dir: tsc refuses explicit files when a tsconfig.json is in the working directory.
    let errors = "";
    try {
      execFileSync(tsc, args, { cwd: dir, encoding: "utf8" });
    } catch (error) {
      errors = (error as { stdout: string }).stdout;
    }
    expect(errors).toBe("");
  }, 30_000);
});

test("saved variables and storage print as TypeScript that compiles against the DOM's localStorage", () => {
  const dir = mkdtempSync(join(tmpdir(), "sprocket-print-"));
  const program = b.program({
    records: [b.record("Goal", { title: types.text })],
    stores: [b.store("goals", types.record("Goal"))],
    globals: [
      { ...b.let("best", b.num(0), types.number), saved: true },
      { ...b.let("names", b.list(types.text), types.list(types.text)), saved: true },
    ],
    scripts: [
      b.onStart([
        b.set("best", b.op(b.v("best"), "+", b.num(1))),
        b.do(b.call("push", b.v("names"), b.text("a"))),
        b.do(
          b.call(
            "storagePut",
            b.v("goals"),
            b.text("run"),
            b.rec("Goal", { title: b.text("Run") }),
          ),
        ),
        b.let(
          "goal",
          b.call("storageGet", b.v("goals"), b.text("run"), b.rec("Goal", { title: b.text("") })),
          types.record("Goal"),
        ),
        b.if(b.call("storageHas", b.v("goals"), b.text("run")), [
          b.do(b.call("storageDelete", b.v("goals"), b.text("run"))),
        ]),
        b.let("keys", b.call("storageKeys", b.v("goals")), types.list(types.text)),
      ]),
    ],
  });
  writeFileSync(join(dir, "main.ts"), printTypeScript(program).code);
  writeFileSync(
    join(dir, "runtime.d.ts"),
    `declare module "@sprocket/runtime" {
  export type Storage<T> = string & { readonly holds?: T };
  export function onStart(script: () => Promise<void>): void;
}
`,
  );
  const tsc = join(import.meta.dirname, "../node_modules/.bin/tsc");
  const args = ["--noEmit", "--strict", "--target", "es2022", "--module", "esnext"];
  let errors = "";
  try {
    execFileSync(tsc, [...args, "--lib", "es2022,dom", "--types", "", "main.ts", "runtime.d.ts"], {
      cwd: dir,
      encoding: "utf8",
    });
  } catch (error) {
    errors = (error as { stdout: string }).stdout;
  }
  expect(errors).toBe("");
}, 30_000);

describe("change scene to an expression", () => {
  test("prints the expression, and sceneName from the runtime", () => {
    const code = printTypeScript(
      b.program({
        scripts: [
          b.onStart([
            b.changeSceneTo(b.op(b.text("Level"), "+", b.call("sceneName"))),
            b.changeScene("Title"),
          ]),
        ],
      }),
    ).code;
    expect(code).toContain('loadScene("Level" + sceneName());');
    expect(code).toContain('loadScene("Title");');
    expect(code).toContain("sceneName");
  });
});

describe("imports and types the printed code needs", () => {
  test("imports changeScene and openPage", () => {
    const code = printTypeScript(
      b.program({ scripts: [b.onStart([b.changeScene("Title"), b.changeScene("Home")])] }),
      undefined,
      { nodes: {}, scenes: ["Title", "Home"], pages: ["Home"] },
    ).code;
    expect(code).toContain('import { loadScene, onStart, openPage } from "@sprocket/runtime";');
  });

  test("imports the node type self is", () => {
    const code = printTypeScript(b.program({ scripts: [b.onStart([b.clone()])] }), undefined, {
      self: "Ship",
      nodes: { Ship: { type: "Sprite", props: {}, signals: {} } },
    }).code;
    expect(code).toContain('import { Sprite, currentNode, onStart } from "@sprocket/runtime";');
  });

  test("names a record literal's type, and a list of records", () => {
    const goal = () => b.rec("Goal", { title: b.text("Run") });
    const code = printTypeScript(
      b.program({
        records: [b.record("Goal", { title: types.text })],
        globals: [b.let("goal", goal()), b.let("goals", b.list(types.record("Goal"), goal()))],
        scripts: [b.onStart([b.let("nums", b.list(types.number, b.num(1)))])],
      }),
    ).code;
    expect(code).toContain('let goal: Goal = { title: "Run" };');
    expect(code).toContain('let goals: Goal[] = [{ title: "Run" }];');
    expect(code).toContain("let nums = [1];");
  });
});

describe("sounds (ADR 0029)", () => {
  const scene = {
    self: "Hero",
    nodes: { Hero: { type: "Sprite", props: {}, signals: {}, sounds: ["jump", "win"] } },
  };
  const program = () =>
    b.program({
      scripts: [
        b.onKey("Space", [
          b.playSound(b.text("jump")),
          b.playSound(b.text("win"), true),
          b.do(b.call("stopAllSounds")),
        ]),
      ],
    });

  test("an app script plays its node's sounds through self, and waits with await", () => {
    const { code } = printTypeScript(program(), undefined, scene);
    expect(code).toContain("const self = currentNode<Sprite>();");
    expect(code).toContain(`onKey("Space", async () => {
  self.audio.play("jump");
  await self.audio.playUntilDone("win");
  stopAllSounds();
});`);
    expect(code).toContain("stopAllSounds }");
  });

  test("play, play until done, stop and setVolume read back as the same code", () => {
    const withStop = b.program({
      scripts: [
        b.onKey("Space", [
          b.playSound(b.text("jump")),
          b.playSound(b.text("win"), true),
          b.stopSound(b.text("jump")),
          b.do(b.call("setVolume", b.text("Music"), b.num(50))),
        ]),
      ],
    });
    const { code } = printTypeScript(withStop, undefined, scene);
    expect(code).toContain('  self.audio.stop("jump");\n  setVolume("Music", 50);');
    const back = parseTypeScript(code, { scene });
    if (back.problem) throw new Error(back.problem.message);
    expect(printTypeScript(back.program, undefined, scene).code).toBe(code);
  });

  test("the Mixer's bus calls read back as the same code", () => {
    const program = b.program({
      scripts: [
        b.onKey("M", [
          b.do(b.call("changeVolume", b.text("Music"), b.num(-10))),
          b.do(b.call("muteBus", b.text("Effects"))),
          b.do(b.call("unmuteBus", b.text("Effects"))),
          b.if(b.call("busMuted", b.text("Music")), [
            b.do(b.call("print", b.call("toText", b.call("volumeOf", b.text("Music"))))),
          ]),
        ]),
      ],
    });
    const { code } = printTypeScript(program, undefined, scene);
    expect(code).toContain('changeVolume("Music", -10);\n  muteBus("Effects");');
    const back = parseTypeScript(code, { scene });
    if (back.problem) throw new Error(back.problem.message);
    expect(printTypeScript(back.program, undefined, scene).code).toBe(code);
  });

  test("a game's script plays them through this", () => {
    const { code } = printTypeScript(
      program(),
      undefined,
      { ...scene, game: true },
      { className: "Hero" },
    );
    expect(code).toContain(`  private async onSpaceKey() {
    this.audio.play("jump");
    await this.audio.playUntilDone("win");
    stopAllSounds();
  }`);
  });
});

describe("names with spaces", () => {
  test("print with an underscore", () => {
    const program = b.program({
      globals: [b.let("jump height", b.num(3), types.number)],
      functions: [
        b.fn("add up", { "first number": types.number }, types.number, [
          b.return(b.op(b.v("first number"), "+", b.v("jump height"))),
        ]),
      ],
      scripts: [
        b.onStart([
          b.let("my total", b.call("add up", b.num(1))),
          b.do(b.call("print", b.v("my total"))),
        ]),
      ],
    });
    const { code } = printTypeScript(program);
    expect(code).toContain("jump_height");
    expect(code).toContain("function add_up(first_number: number)");
    expect(code).toContain("let my_total = ");
    expect(code).not.toContain("jump height");
  });
});

test("empty bodies print as {}", () => {
  expect(
    printTypeScript(b.program({ scripts: [b.onStart([b.repeat(b.num(2), [])])] })).code,
  ).toContain("++) {}");
  expect(printTypeScript(b.program({ scripts: [b.onStart([])] })).code).toContain(
    "onStart(async () => {});",
  );
  const long = printTypeScript(
    b.program({
      scripts: [
        b.onStart([
          b.do(b.call("screenWidth")),
          b.do(b.call("screenHeight")),
          b.do(b.call("randomInt", b.num(1), b.num(2))),
          b.do(b.call("wait", b.num(1))),
          b.do(b.call("stopAllSounds")),
          b.do(b.call("sceneName")),
        ]),
      ],
    }),
  ).code;
  expect(long.split("\n")[0]).toBe("import {");
});

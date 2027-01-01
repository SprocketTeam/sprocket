import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import {
  b,
  check,
  parseTypeScript,
  printTypeScript,
  Runtime,
  types,
  type Program,
  type SceneInfo,
  type Value,
} from "../src/index.ts";

const scene: SceneInfo = {
  self: "Player",
  game: true,
  nodes: {
    Player: { type: "Sprite", props: { x: types.number }, signals: {} },
    Score: { type: "Label", props: { text: types.text }, signals: {} },
    Reset: { type: "Button", props: {}, signals: { pressed: [] } },
  },
};

function game(): Program {
  const speed = b.let("speed", b.num(100));
  speed.public = true;
  return b.program({
    globals: [speed, b.let("score", b.num(0))],
    functions: [
      b.fn("show", {}, types.void, [
        b.setProp("Score", "text", b.op(b.text("Score: "), "+", b.call("toText", b.v("score")))),
      ]),
    ],
    scripts: [
      b.onStart([b.do(b.call("show"))]),
      b.everyFrame([
        b.setProp(
          "self",
          "x",
          b.op(b.prop("self", "x"), "+", b.op(b.v("speed"), "*", b.v("delta"))),
        ),
      ]),
      b.onKey("Space", [b.set("score", b.op(b.v("score"), "+", b.num(1))), b.do(b.call("show"))]),
      b.on("Reset", "pressed", {}, [b.set("score", b.num(0)), b.do(b.call("show"))]),
    ],
  });
}

function host(props: Record<string, Record<string, Value>>) {
  return {
    info: scene,
    get: (node: string, prop: string) => props[node === "self" ? "Player" : node]![prop]!,
    set: (node: string, prop: string, value: Value) => {
      props[node === "self" ? "Player" : node]![prop] = value;
    },
  };
}

describe("a script is a class", () => {
  test("prints as a class that extends its node's type", () => {
    const program = game();
    expect(check(program, scene).diagnostics).toEqual([]);
    const { code } = printTypeScript(program, undefined, scene, { className: "Player" });
    expect(code).toBe(`import { Sprite, on, onKey } from "@sprocket/runtime";
import { Reset, Score } from "./scene";

export default class Player extends Sprite {
  public speed = 100;
  private score = 0;

  private show(): void {
    Score.text = "Score: " + String(this.score);
  }

  private start() {
    this.show();
  }

  private update(delta: number) {
    this.x = this.x + this.speed * delta;
  }

  @onKey("Space")
  private onSpaceKey() {
    this.score = this.score + 1;
    this.show();
  }

  @on(Reset.pressed)
  private onResetPressed() {
    this.score = 0;
    this.show();
  }
}
`);
  });

  test("a listener in a class points to an @on method", () => {
    const { problem } = parseTypeScript(
      `import { Sprite } from "@sprocket/runtime";

export default class Player extends Sprite {
  private start() {
    Reset.pressed.listen(() => {});
  }
}
`,
      { scene },
    );
    expect(problem?.message).toBe(
      "In a class, write this as a method: `@on(Reset.pressed) private onResetPressed() { … }`.",
    );
  });

  test("a local with a field's name isn't the field", () => {
    const program = b.program({
      globals: [b.let("score", b.num(0))],
      scripts: [b.onStart([b.let("score", b.num(5)), b.do(b.call("print", b.v("score")))])],
    });
    const { code } = printTypeScript(program, undefined, scene, { className: "Player" });
    expect(code).toContain("let score = 5;\n    console.log(score);");
  });

  test("two of the same event get their own method names", () => {
    const program = b.program({ scripts: [b.onStart([]), b.onStart([])] });
    const { code } = printTypeScript(program, undefined, scene, { className: "Player" });
    expect(code).toContain("private start() {");
    expect(code).toContain("private start2() {");
  });

  test("an app's script stays freeform", () => {
    const { code } = printTypeScript(
      game(),
      undefined,
      { ...scene, game: false },
      {
        className: "Player",
      },
    );
    expect(code).not.toContain("class Player");
    expect(code).toContain("let score = 0;");
  });

  test("without a class name, it prints as before", () => {
    const { code } = printTypeScript(game(), undefined, scene);
    expect(code).toContain("onFrame((delta: number) => {");
    expect(code).not.toContain("class Player");
  });

  test("the class form compiles with the TypeScript compiler", () => {
    const dir = mkdtempSync(join(tmpdir(), "sprocket-script-class-"));
    const { code } = printTypeScript(game(), undefined, scene, { className: "Player" });
    writeFileSync(join(dir, "main.ts"), code);
    writeFileSync(
      join(dir, "runtime.d.ts"),
      `declare module "@sprocket/runtime" {
  export class Sprite { x: number }
  export type Signal = { readonly brand: unique symbol };
  export function on(signal: Signal): (method: Function, context: ClassMethodDecoratorContext) => void;
  export function onKey(key: string): (method: Function, context: ClassMethodDecoratorContext) => void;
}
`,
    );
    writeFileSync(
      join(dir, "scene.d.ts"),
      `export declare const Score: { text: string };
export declare const Reset: { pressed: import("@sprocket/runtime").Signal };
`,
    );
    const tsc = join(import.meta.dirname, "../node_modules/.bin/tsc");
    const args = ["--noEmit", "--strict", "--target", "es2022", "--module", "esnext"];
    args.push("--lib", "es2022", "--types", "", "main.ts", "runtime.d.ts");
    let errors = "";
    try {
      execFileSync(tsc, args, { cwd: dir, encoding: "utf8" });
    } catch (error) {
      errors = (error as { stdout: string }).stdout;
    }
    expect(errors).toBe("");
  }, 30_000);
});

describe("every frame", () => {
  test("runs once a frame with the seconds since the last one", () => {
    const props = { Player: { x: 0 }, Score: { text: "" }, Reset: {} };
    const runtime = new Runtime(game(), { scene: host(props) });
    runtime.start();
    for (let i = 0; i < 10; i++) runtime.tick(0.1);
    expect(props.Player.x).toBeCloseTo(100);
    expect(props.Score.text).toBe("Score: 0");
  });

  test("a frame that waits isn't started again until it's done", () => {
    const program = b.program({
      globals: [b.let("frames", b.num(0))],
      scripts: [
        b.everyFrame([
          b.set("frames", b.op(b.v("frames"), "+", b.num(1))),
          b.do(b.call("wait", b.num(1))),
        ]),
      ],
    });
    const runtime = new Runtime(program);
    runtime.start();
    for (let i = 0; i < 5; i++) runtime.tick(0.1);
    expect(runtime.inspect().globals.frames).toBe(1);
  });

  test("a step of no time doesn't count as a frame", () => {
    const program = b.program({
      globals: [b.let("frames", b.num(0))],
      scripts: [b.everyFrame([b.set("frames", b.op(b.v("frames"), "+", b.num(1)))])],
    });
    const runtime = new Runtime(program);
    runtime.start();
    runtime.tick(0);
    runtime.tick(1 / 60);
    expect(runtime.inspect().globals.frames).toBe(1);
  });
});

describe("public variables", () => {
  test("a node's own value replaces the starting value", () => {
    const props = { Player: { x: 0 }, Score: { text: "" }, Reset: {} };
    const runtime = new Runtime(game(), { scene: host(props), fields: { speed: 10, score: 99 } });
    runtime.start();
    runtime.tick(1);
    expect(props.Player.x).toBe(10);
    // `score` is private, so the node can't set it.
    expect(runtime.inspect().globals.score).toBe(0);
  });
});

describe("static variables", () => {
  const counter = (isStatic: boolean) => {
    const count = b.let("count", b.num(0));
    if (isStatic) count.static = true;
    return b.program({
      globals: [count],
      scripts: [b.onStart([b.set("count", b.op(b.v("count"), "+", b.num(1)))])],
    });
  };

  test("print as static fields read through the class", () => {
    const { code } = printTypeScript(counter(true), undefined, scene, { className: "Player" });
    expect(code).toContain("private static count = 0;");
    expect(code).toContain("Player.count = Player.count + 1;");
  });

  test("every variable of a script file is static", () => {
    const file: SceneInfo = {
      self: "Stats",
      game: true,
      singleton: true,
      nodes: { Stats: { type: "Node", props: {}, signals: {} } },
    };
    const program = counter(false);
    program.globals[0]!.public = true;
    const { code } = printTypeScript(program, undefined, file, { className: "Stats" });
    expect(code).toContain("public static count = 0;");
    const parsed = parseTypeScript(code, { scene: file, className: "Stats" });
    if (parsed.problem) throw new Error(parsed.problem.message);
    expect(parsed.program.globals[0]?.static).toBeUndefined();
    expect(parsed.program.scripts[0]?.body[0]).toMatchObject({ kind: "set", name: "count" });
    const missing = parseTypeScript(code.replace("public static", "public"), { scene: file });
    expect(missing.problem?.message).toBe(
      "A script file's variables are `static`, since there's only one of it.",
    );
  });

  test("read back from TypeScript", () => {
    const { code } = printTypeScript(counter(true), undefined, scene, { className: "Player" });
    const parsed = parseTypeScript(code, { scene, className: "Player" });
    if (parsed.problem) throw new Error(parsed.problem.message);
    expect(parsed.program.globals[0]?.static).toBe(true);
    expect(parsed.program.scripts[0]?.body[0]).toMatchObject({ kind: "set", name: "count" });
  });

  test("are shared by every runtime of the script", () => {
    const shared = new Map<string, Value>();
    for (let i = 0; i < 3; i++) {
      const runtime = new Runtime(counter(true), { shared });
      runtime.start();
      runtime.tick(0);
    }
    expect(shared.get("count")).toBe(3);
    const own = new Runtime(counter(false), { shared: new Map() });
    own.start();
    own.tick(0);
    expect(own.inspect().globals.count).toBe(1);
  });
});

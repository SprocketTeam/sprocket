import { describe, expect, test } from "vite-plus/test";
import {
  b,
  check,
  memoryStorage,
  parseTypeScript,
  printTypeScript,
  Runtime,
  savedKey,
  types,
  type Expr,
  type LetStmt,
  type Program,
  type SceneInfo,
  type StorageHost,
} from "../src/index.ts";

const saved = (name: string, value: Expr, type = types.number): LetStmt => ({
  ...b.let(name, value, type),
  saved: true,
});

function run(program: Program, storage: StorageHost, scriptName?: string) {
  const output: string[] = [];
  const runtime = new Runtime(program, {
    print: (t) => output.push(t),
    storage,
    ...(scriptName && { scriptName }),
  });
  runtime.start();
  for (let i = 0; i < 10; i++) runtime.tick(1 / 60);
  return output;
}

const bestProgram = () =>
  b.program({
    globals: [saved("best", b.num(10))],
    scripts: [
      b.onStart([
        b.set("best", b.op(b.v("best"), "+", b.num(1))),
        b.do(b.call("print", b.call("toText", b.v("best")))),
      ]),
    ],
  });

describe("saved variables", () => {
  test("keep their value between runs, starting at the initial value once", () => {
    const storage = memoryStorage();
    expect(check(bestProgram()).diagnostics).toEqual([]);
    expect(run(bestProgram(), storage)).toEqual(["11"]);
    expect(run(bestProgram(), storage)).toEqual(["12"]);
    expect(storage.get(savedKey("best"))).toBe(12);
  });

  test("are kept apart by script name", () => {
    const storage = memoryStorage();
    run(bestProgram(), storage, "Player");
    expect(run(bestProgram(), storage, "Enemy")).toEqual(["11"]);
    expect(storage.get("$saved:Player.best")).toBe(11);
  });

  test("save lists changed in place", () => {
    const storage = memoryStorage();
    const program = () =>
      b.program({
        globals: [saved("names", b.list(types.text), types.list(types.text))],
        scripts: [
          b.onStart([
            b.do(b.call("push", b.v("names"), b.text("a"))),
            b.do(b.call("print", b.call("toText", b.call("length", b.v("names"))))),
          ]),
        ],
      });
    expect(run(program(), storage)).toEqual(["1"]);
    expect(run(program(), storage)).toEqual(["2"]);
  });

  test("ignore a saved value of another kind", () => {
    const storage = memoryStorage();
    storage.set(savedKey("best"), "oops");
    expect(run(bestProgram(), storage)).toEqual(["11"]);
  });

  test("can't hold objects or be local", () => {
    const program = b.program({
      classes: [b.class("Thing", [])],
      globals: [saved("thing", b.new("Thing"), types.instance("Thing"))],
      scripts: [b.onStart([saved("local", b.num(0))])],
    });
    expect(check(program).diagnostics.map((d) => d.message)).toEqual([
      "A saved variable can hold numbers, text, lists, and records, but not objects.",
      "Only a script variable can be saved, not a local one.",
    ]);
  });

  test("print as localStorage in an app's script: loaded at the start, saved when set", () => {
    const { code } = printTypeScript(bestProgram(), undefined, undefined, { className: "Main" });
    expect(code).toBe(`import { onStart } from "@sprocket/runtime";

let best: number = 10;
const savedBest = JSON.parse(localStorage.getItem("$saved:Main.best") ?? "null");
if (typeof savedBest === "number") best = savedBest;

onStart(async () => {
  best = best + 1;
  localStorage.setItem("$saved:Main.best", JSON.stringify(best));
  console.log(String(best));
});
`);
  });

  test("print as fields loaded in the constructor of a game's class", () => {
    const scene: SceneInfo = {
      self: "Player",
      game: true,
      nodes: { Player: { type: "Sprite", props: {}, signals: {} } },
    };
    const program = bestProgram();
    program.globals.push({ ...saved("jumps", b.num(0)), public: true });
    const { code } = printTypeScript(program, undefined, scene, { className: "Player" });
    expect(code).toContain('import { Sprite } from "@sprocket/runtime";');
    expect(code).toContain(`  private best: number = 10;
  public jumps: number = 0;

  constructor() {
    super();
    const savedBest = JSON.parse(localStorage.getItem("$saved:Player.best") ?? "null");
    if (typeof savedBest === "number") this.best = savedBest;
    const savedJumps = JSON.parse(localStorage.getItem("$saved:Player.jumps") ?? "null");
    if (typeof savedJumps === "number") this.jumps = savedJumps;
  }`);
    expect(code).toContain(`    this.best = this.best + 1;
    localStorage.setItem("$saved:Player.best", JSON.stringify(this.best));`);
  });

  test("print a save after a list or record changes in place, and check the kind they load", () => {
    const program = b.program({
      records: [b.record("Stats", { wins: types.number })],
      globals: [
        saved("names", b.list(types.text), types.list(types.text)),
        saved("stats", b.rec("Stats", { wins: b.num(0) }), types.record("Stats")),
        { ...b.let("name", b.text("")), saved: true },
      ],
      scripts: [
        b.onStart([
          b.do(b.call("push", b.v("names"), b.text("a"))),
          b.setField(b.v("stats"), "wins", b.num(1)),
          b.do(b.call("print", b.v("name"))),
        ]),
      ],
    });
    const { code } = printTypeScript(program);
    expect(code).toContain("if (Array.isArray(savedNames)) names = savedNames;");
    expect(code).toContain(
      'if (typeof savedStats === "object" && savedStats !== null && !Array.isArray(savedStats)) stats = savedStats;',
    );
    expect(code).toContain('if (typeof savedName === "string") name = savedName;');
    expect(code).toContain(`  names.push("a");
  localStorage.setItem("$saved:names", JSON.stringify(names));
  stats.wins = 1;
  localStorage.setItem("$saved:stats", JSON.stringify(stats));
  console.log(name);
});`);
  });

  test("the key printed is the key the runtime keeps it under", () => {
    const storage = memoryStorage();
    run(bestProgram(), storage, "Main");
    const { code } = printTypeScript(bestProgram(), undefined, undefined, { className: "Main" });
    const [, key] = /localStorage\.getItem\("([^"]+)"\)/.exec(code)!;
    expect(storage.get(key!)).toBe(11);
  });

  test("a local with the same name isn't the saved box", () => {
    const program = b.program({
      globals: [saved("best", b.num(0))],
      functions: [
        b.fn("show", { best: types.number }, types.void, [
          b.do(b.call("print", b.call("toText", b.v("best")))),
        ]),
      ],
    });
    const { code } = printTypeScript(program);
    expect(code).toContain("  console.log(String(best));");
    expect(code.match(/setItem/g)).toBeNull();
  });
});

describe("variables an extension keeps", () => {
  const cloudBest = () => {
    const program = bestProgram();
    program.globals[0]!.storage = "cloud";
    return program;
  };

  test("are saved under a $cloud key, apart from plain saved ones", () => {
    const storage = memoryStorage();
    expect(check(cloudBest()).diagnostics).toEqual([]);
    expect(run(cloudBest(), storage, "Store")).toEqual(["11"]);
    expect(storage.get("$cloud:Store.best")).toBe(11);
    expect(storage.get("$saved:Store.best")).toBeUndefined();
    expect(run(cloudBest(), storage, "Store")).toEqual(["12"]);
  });

  test("have to be saved too", () => {
    const program = b.program({ globals: [{ ...b.let("best", b.num(0)), storage: "cloud" }] });
    expect(check(program).diagnostics.map((d) => d.message)).toEqual([
      "A variable an extension keeps is a saved one: turn on Saved too.",
    ]);
  });

  test("print with their $cloud key and read back as kept by cloud", () => {
    const code = printTypeScript(cloudBest(), undefined, undefined, { className: "Store" }).code;
    expect(code).toContain('localStorage.getItem("$cloud:Store.best")');
    const parsed = parseTypeScript(code, { className: "Store" });
    if (!("program" in parsed)) throw new Error(parsed.problem.message);
    expect(parsed.program.globals[0]).toMatchObject({
      name: "best",
      saved: true,
      storage: "cloud",
    });
  });
});

describe("shared records", () => {
  const scene: SceneInfo = {
    nodes: {},
    records: [b.record("Task", { title: types.text, done: types.boolean })],
  };

  test("an autoload's record can be made and read in another script", () => {
    const program = b.program({
      globals: [b.let("first", b.rec("Task", { title: b.text("Wash"), done: b.bool(false) }))],
      scripts: [b.onStart([b.do(b.call("print", b.field(b.v("first"), "title")))])],
    });
    expect(check(program, scene).diagnostics).toEqual([]);
    expect(check(program).diagnostics).not.toEqual([]);
  });
});

import { describe, expect, test } from "vite-plus/test";
import {
  b,
  check,
  memoryStorage,
  parseTypeScript,
  printTypeScript,
  Runtime,
  types,
  type Program,
  type StorageHost,
} from "../src/index.ts";

const goal = b.record("Goal", { title: types.text, done: types.boolean });
const goals = () => b.store("goals", types.record("Goal"));

function run(program: Program, storage: StorageHost = memoryStorage()) {
  const output: string[] = [];
  const runtime = new Runtime(program, { print: (t) => output.push(t), storage });
  runtime.start();
  for (let i = 0; i < 10; i++) runtime.tick(1 / 60);
  return { output, runtime };
}

describe("storage", () => {
  test("saves and reads back typed values", () => {
    const program = b.program({
      records: [goal],
      stores: [goals()],
      scripts: [
        b.onStart([
          b.do(
            b.call(
              "storagePut",
              b.v("goals"),
              b.text("run"),
              b.rec("Goal", { title: b.text("Run 5k"), done: b.bool(false) }),
            ),
          ),
          b.let(
            "found",
            b.call(
              "storageGet",
              b.v("goals"),
              b.text("run"),
              b.rec("Goal", { title: b.text("none"), done: b.bool(false) }),
            ),
          ),
          b.do(b.call("print", b.field(b.v("found"), "title"))),
          b.do(
            b.call("print", b.call("toText", b.call("storageHas", b.v("goals"), b.text("swim")))),
          ),
        ]),
      ],
    });
    expect(check(program).diagnostics).toEqual([]);
    expect(run(program).output).toEqual(["Run 5k", "false"]);
  });

  test("outlasts a run when the host keeps it", () => {
    const storage = memoryStorage();
    const stores = [b.store("counts", types.number)];
    const bump = () =>
      b.program({
        stores,
        scripts: [
          b.onStart([
            b.let(
              "n",
              b.op(b.call("storageGet", b.v("counts"), b.text("runs"), b.num(0)), "+", b.num(1)),
            ),
            b.do(b.call("storagePut", b.v("counts"), b.text("runs"), b.v("n"))),
            b.do(b.call("print", b.call("toText", b.v("n")))),
          ]),
        ],
      });
    expect(run(bump(), storage).output).toEqual(["1"]);
    expect(run(bump(), storage).output).toEqual(["2"]);
  });

  test("lists and deletes keys", () => {
    const program = b.program({
      stores: [b.store("tags", types.text)],
      scripts: [
        b.onStart([
          b.do(b.call("storagePut", b.v("tags"), b.text("b"), b.text("x"))),
          b.do(b.call("storagePut", b.v("tags"), b.text("a"), b.text("y"))),
          b.do(b.call("storageDelete", b.v("tags"), b.text("b"))),
          b.do(
            b.call("print", b.call("toText", b.call("length", b.call("storageKeys", b.v("tags"))))),
          ),
        ]),
      ],
    });
    expect(run(program).output).toEqual(["1"]);
  });

  test("only takes values of its type, and can't be replaced", () => {
    const program = b.program({
      stores: [b.store("counts", types.number)],
      scripts: [
        b.onStart([
          b.do(b.call("storagePut", b.v("counts"), b.text("a"), b.text("three"))),
          b.set("counts", b.num(1)),
        ]),
      ],
    });
    expect(check(program).diagnostics).toHaveLength(2);
  });

  test("prints as real localStorage calls, with JSON, under the store's name", () => {
    const program = b.program({
      records: [goal],
      stores: [goals()],
      scripts: [
        b.onStart([
          b.do(b.call("storageDelete", b.v("goals"), b.text("run"))),
          b.let("keys", b.call("storageKeys", b.v("goals"))),
          b.do(
            b.call(
              "storagePut",
              b.v("goals"),
              b.op(b.text("swim"), "+", b.text("2")),
              b.rec("Goal", { title: b.text("Swim"), done: b.bool(false) }),
            ),
          ),
          b.do(
            b.call(
              "print",
              b.field(
                b.call(
                  "storageGet",
                  b.v("goals"),
                  b.text("run"),
                  b.rec("Goal", { title: b.text(""), done: b.bool(false) }),
                ),
                "title",
              ),
            ),
          ),
          b.if(b.call("storageHas", b.v("goals"), b.text("run")), []),
        ]),
      ],
    });
    const { code } = printTypeScript(program);
    expect(code).toContain('import { type Storage, onStart } from "@sprocket/runtime";');
    expect(code).toContain('const goals: Storage<Goal> = "goals:";');
    const read = parseTypeScript(code);
    if (read.problem) throw new Error(read.problem.message);
    expect(read.program.stores![0]!.value).toEqual(types.record("Goal"));
    expect(printTypeScript(read.program).code).toBe(code);
    const bare = parseTypeScript(code.replace(": Storage<Goal>", ""), { previous: program });
    if (bare.problem) throw new Error(bare.problem.message);
    expect(bare.program.stores![0]!.value).toEqual(types.record("Goal"));
    expect(code).toContain('  localStorage.removeItem(goals + "run");');
    expect(code).toContain(
      "  let keys = Object.keys(localStorage).filter((k) => k.startsWith(goals)).map((k) => k.slice(goals.length)).sort();",
    );
    expect(code).toContain(
      '  localStorage.setItem(goals + ("swim" + "2"), JSON.stringify({ title: "Swim", done: false }));',
    );
    expect(code).toContain(
      '  console.log((JSON.parse(localStorage.getItem(goals + "run") ?? "null") ?? { title: "", done: false }).title);',
    );
    expect(code).toContain('  if (localStorage.getItem(goals + "run") !== null) {');
    // Nothing waits: localStorage answers at once.
    expect(code).toContain("onStart(async () => {");
    expect(code).not.toContain("await");
  });
});

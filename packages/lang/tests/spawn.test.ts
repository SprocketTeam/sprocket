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
  type SceneInfo,
  type Stmt,
  type Value,
} from "../src/index.ts";

const scene: SceneInfo = {
  self: "Main",
  nodes: {
    Main: { type: "Group2D", props: {}, signals: {} },
    Row: { type: "Container", props: {}, signals: {} },
  },
  scenes: ["Coin", "Plain"],
  spawnValues: { Coin: { worth: types.number, "coin name": types.text } },
};

const starts = (...body: Stmt[]) => b.program({ scripts: [b.onStart(body)] });
const problems = (...body: Stmt[]) =>
  check(starts(...body), scene).diagnostics.map((p) => p.message);
const parsed = (text: string, previous?: Program) => {
  const result = parseTypeScript(text, { previous });
  if (result.problem) throw new Error(result.problem.message);
  return result.program;
};
const withoutIds = (value: unknown) =>
  JSON.parse(JSON.stringify(value, (key, v) => (key === "id" ? undefined : v)));

describe("spawn with starting values", () => {
  test("prints and reads back at a point and in a node, with and without values", () => {
    const program = starts(
      b.spawn("Coin", b.num(1), b.num(2)),
      b.spawn("Coin", b.num(1), b.num(2), { worth: b.op(b.num(2), "*", b.num(3)) }),
      b.spawnIn("Coin", "Row"),
      b.spawnIn("Coin", "Row", { worth: b.num(5), "coin name": b.text("Gold") }),
      b.spawnIn("Coin", "self", { worth: b.num(5) }),
    );
    const { code } = printTypeScript(program);
    expect(code).toContain("spawn(Coin, 1, 2);");
    expect(code).toContain("spawn(Coin, 1, 2, { worth: 2 * 3 });");
    expect(code).toContain("spawn(Coin, Row);");
    expect(code).toContain('spawn(Coin, Row, { worth: 5, coin_name: "Gold" });');
    expect(printTypeScript(parsed(code, program)).code).toBe(code);
    const fresh = parsed(code);
    expect(printTypeScript(fresh).code).toBe(code);
    expect(withoutIds(fresh.scripts[0]!.body.slice(0, 3))).toEqual(
      withoutIds(program.scripts[0]!.body.slice(0, 3)),
    );
  });

  test("prints values as Python keywords", () => {
    const { code } = printPython(
      starts(
        b.spawn("Coin", b.num(1), b.num(2), { worth: b.num(5) }),
        b.spawnIn("Coin", "Row", { worth: b.num(5) }),
      ),
    );
    expect(code).toContain("spawn(Coin, 1, 2, worth=5)");
    expect(code).toContain("spawn(Coin, Row, worth=5)");
  });

  test("checks the node, the names, and the types", () => {
    expect(
      problems(b.spawnIn("Coin", "Row", { worth: b.num(1), coin_name: b.text("Gold") })),
    ).toEqual([]);
    expect(problems(b.spawnIn("Coin", "Row", { price: b.num(1) }))).toEqual([
      "`Coin` has no public variable called `price`.",
    ]);
    expect(problems(b.spawnIn("Coin", "Row", { worth: b.text("lots") }))).toHaveLength(1);
    expect(problems(b.spawnIn("Coin", "Gone"))).toHaveLength(1);
    expect(problems(b.spawnIn("Nope", "Row"))).toHaveLength(1);
    const twice = b.spawnIn("Coin", "Row", { worth: b.num(1) });
    if (twice.kind === "spawnIn") twice.values!.push({ name: "worth", value: b.num(2) });
    expect(problems(twice)).toEqual(["`worth` is set twice."]);
  });

  test("a wrong shape says what spawn takes", () => {
    const { problem } = parseTypeScript(`onStart(async () => {
  spawn(Coin, 1, 2, 3);
});
`);
    expect(problem?.message).toContain("`spawn` takes a scene, then x and y");
  });

  test("gives the host the place and the worked out values", () => {
    const calls: unknown[] = [];
    const runtime = new Runtime(
      starts(
        b.let("n", b.num(4)),
        b.spawn("Coin", b.num(1), b.num(2)),
        b.spawnIn("Coin", "Row", { worth: b.op(b.v("n"), "+", b.num(1)) }),
      ),
      {
        scene: {
          info: scene,
          get: () => 0 as Value,
          set: () => {},
          spawn: (...args) => void calls.push(args),
        },
      },
    );
    runtime.start();
    runtime.tick(0);
    expect(calls).toEqual([
      ["Coin", { x: 1, y: 2 }, {}],
      ["Coin", { node: "Row" }, { worth: 5 }],
    ]);
  });
});

import { describe, expect, test } from "vite-plus/test";
import {
  assignable,
  b,
  check,
  describeType,
  isSprocketType,
  printType,
  types,
  type Expr,
  type Program,
} from "../src/index.ts";
import { crewProgram } from "./crew.ts";

const messages = (program: Program) => check(program).diagnostics.map((d) => d.message);

describe("check", () => {
  test("Color is Sprocket's own type: text underneath, printed as string", () => {
    expect(describeType(types.color)).toBe("Color");
    expect(isSprocketType(types.color)).toBe(true);
    expect(printType(types.color)).toBe("string");
    expect(assignable(types.color, types.text)).toBe(true);
    expect(assignable(types.text, types.color)).toBe(true);
    expect(assignable(types.color, types.number)).toBe(false);
  });

  test("not works on true or false, numbers and text, like ! in TypeScript", () => {
    const notOf = (value: Expr) =>
      b.program({ scripts: [b.onStart([b.do(b.call("print", b.call("toText", b.not(value))))])] });
    for (const value of [b.bool(true), b.num(0), b.text("")])
      expect(check(notOf(value)).diagnostics).toEqual([]);
    expect(check(notOf(b.list(types.number, b.num(1)))).diagnostics).toHaveLength(1);
  });

  test("a union takes any of its types, but not others", () => {
    const either = types.union(types.number, types.text);
    const program = b.program({
      scripts: [
        b.onStart([
          b.let("x", b.num(1), either),
          b.set("x", b.text("one")),
          b.set("x", b.bool(true)),
        ]),
      ],
    });
    expect(messages(program)).toEqual(["`x` needs a number or text, but this is a boolean."]);
  });

  test("records what each slot asks for, so the editor can retype a literal", () => {
    const value = b.num(5);
    const program = b.program({
      scripts: [b.onStart([b.let("x", b.text("hi")), b.set("x", value)])],
    });
    expect(check(program).expected.get(value.id)).toEqual(types.text);
  });

  test("a union can't be used where only one of its types fits", () => {
    const program = b.program({
      scripts: [
        b.onStart([
          b.let("x", b.num(1), types.union(types.number, types.text)),
          b.let("y", b.op(b.v("x"), "*", b.num(2))),
        ]),
      ],
    });
    expect(messages(program)).toEqual([
      '"*" works on numbers, but got a number or text and a number.',
    ]);
  });

  test("no type accepts anything and goes anywhere", () => {
    const program = b.program({
      scripts: [
        b.onStart([
          b.let("x", b.num(1), types.any),
          b.set("x", b.text("hi")),
          b.let("y", b.op(b.v("x"), "*", b.num(2)), types.number),
          b.do(b.call("print", b.v("x"))),
        ]),
      ],
    });
    expect(messages(program)).toEqual([]);
  });

  test("prints unions and no type as TypeScript", () => {
    expect(printType(types.list(types.union(types.number, types.text)))).toBe(
      "(number | string)[]",
    );
    expect(printType(types.any)).toBe("any");
    expect(types.union(types.number, types.any)).toEqual(types.any);
    expect(types.union(types.text, types.text)).toEqual(types.text);
  });

  test("accepts the Crew program", () => {
    expect(check(crewProgram()).diagnostics).toEqual([]);
  });

  test("explains mixing text and numbers instead of coercing", () => {
    const sum = b.op(b.text("abc"), "+", b.num(1));
    const { diagnostics } = check(b.program({ scripts: [b.onStart([b.let("x", sum)])] }));
    expect(diagnostics).toEqual([
      {
        nodeId: sum.id,
        message:
          "Can't add text and a number. Join them as text with `toText`, or add them as numbers with `toNumber`.",
      },
    ]);
  });

  test("reports unknown variables and functions", () => {
    expect(
      messages(
        b.program({ scripts: [b.onStart([b.set("score", b.num(1)), b.do(b.call("jump"))])] }),
      ),
    ).toEqual(["There's no variable called `score`.", "There's no function called `jump`."]);
  });

  test("requires every record field", () => {
    const program = b.program({
      records: [b.record("Goal", { name: types.text, streak: types.number })],
      scripts: [b.onStart([b.let("g", b.rec("Goal", { name: b.text("Run") }))])],
    });
    expect(messages(program)).toEqual(["A new `Goal` needs `streak`."]);
  });

  test("requires functions to return on every path", () => {
    const program = b.program({
      functions: [
        b.fn("sign", { n: types.number }, types.number, [
          b.if(b.op(b.v("n"), ">", b.num(0)), [b.return(b.num(1))]),
        ]),
      ],
    });
    expect(messages(program)).toEqual([
      "`sign` returns number, but it can finish without returning one.",
    ]);
  });

  test("accepts returns on both branches of an if", () => {
    const program = b.program({
      functions: [
        b.fn("sign", { n: types.number }, types.number, [
          b.if(b.op(b.v("n"), ">", b.num(0)), [b.return(b.num(1))], [b.return(b.num(-1))]),
        ]),
      ],
    });
    expect(messages(program)).toEqual([]);
  });

  test("treats functions that wait, directly or indirectly, as async", () => {
    const program = b.program({
      functions: [
        b.fn("pause", {}, types.void, [b.do(b.call("wait", b.num(1)))]),
        b.fn("pauseTwice", {}, types.void, [b.do(b.call("pause")), b.do(b.call("pause"))]),
        b.fn("instant", {}, types.number, [b.return(b.num(1))]),
      ],
    });
    expect([...check(program).asyncFunctions].sort()).toEqual(["pause", "pauseTwice"]);
  });

  test("forbids pausing while setting up globals", () => {
    const program = b.program({
      functions: [
        b.fn("slow", {}, types.number, [b.do(b.call("wait", b.num(1))), b.return(b.num(1))]),
      ],
      globals: [b.let("x", b.call("slow"))],
    });
    expect(messages(program)).toEqual([
      "`slow` pauses, so it can't be used to set up a variable before the program starts.",
    ]);
  });

  test("rejects reserved and invalid names", () => {
    expect(
      messages(b.program({ globals: [b.let("class", b.num(1)), b.let("2fast", b.num(1))] })),
    ).toEqual([
      "`class` is a reserved word. Pick a different name.",
      "`2fast` can't be used as a name. Use letters, digits, spaces and _, and don't start with a digit.",
    ]);
  });

  test("forbids reassigning a for-each item", () => {
    const program = b.program({
      scripts: [
        b.onStart([b.forEach("n", b.list(types.number, b.num(1)), [b.set("n", b.num(2))])]),
      ],
    });
    expect(messages(program)).toEqual(["`n` is a loop's own variable and can't be changed."]);
  });

  test("checks builtin arguments", () => {
    const program = b.program({
      scripts: [b.onStart([b.do(b.call("push", b.list(types.number), b.text("x")))])],
    });
    expect(messages(program)).toEqual([
      "`push(list, item)` expects a number here, but got a text.",
    ]);
  });
  test("records which variables are visible where a block could go", () => {
    const step = b.set("total", b.op(b.v("total"), "+", b.v("n")));
    const loop = b.forEach("n", b.v("scores"), [step]);
    const total = b.let("total", b.num(0));
    const script = b.onStart([total, loop]);
    const program = b.program({
      globals: [b.let("scores", b.list(types.number, b.num(3)))],
      scripts: [script],
    });
    const names = (position: string) =>
      check(program)
        .scopes.get(position)
        ?.map((v) => v.name);

    expect(names(`${script.id}:body`)).toEqual(["scores"]);
    expect(names(total.id)).toEqual(["scores"]);
    expect(names(`${total.id}:after`)).toEqual(["total", "scores"]);
    expect(names(`${loop.id}:body`)).toEqual(["n", "total", "scores"]);
    expect(check(program).scopes.get(step.id)?.[0]).toEqual({
      name: "n",
      type: types.number,
      constant: true,
    });
  });
  test("reports empty slots and refuses to type them", () => {
    const hole = b.hole();
    const program = b.program({ scripts: [b.onStart([b.do(b.call("print", hole))])] });
    expect(check(program).diagnostics).toEqual([
      { nodeId: hole.id, message: "This slot is empty. Pick a block to put in it." },
    ]);
  });
});

describe("change scene to", () => {
  const go = (to: Expr) => check(b.program({ scripts: [b.onStart([b.changeSceneTo(to)])] }));

  test("takes text, and only text", () => {
    expect(go(b.op(b.text("Level"), "+", b.call("sceneName"))).diagnostics).toEqual([]);
    const [problem] = go(b.num(3)).diagnostics;
    expect(problem?.message).toContain("needs a Scene");
  });
});

describe("sounds", () => {
  const scene = {
    self: "Hero",
    nodes: { Hero: { type: "Sprite", props: {}, signals: {}, sounds: ["jump"] } },
  };
  const play = (sound: Expr, info: Parameters<typeof check>[1] = scene) =>
    check(b.program({ scripts: [b.onStart([b.playSound(sound, true)])] }), info).diagnostics.map(
      (d) => d.message,
    );

  test("a name the node has is fine, and so is a name worked out while running", () => {
    expect(play(b.text("jump"))).toEqual([]);
    expect(play(b.op(b.text("ju"), "+", b.text("mp")))).toEqual([]);
  });

  test("a name it doesn't have, or no node at all, is a problem", () => {
    expect(play(b.text("jmp"))).toEqual(["There's no sound named `jmp` on Hero."]);
    expect(play(b.text(""))).toEqual(["Pick a sound to play."]);
    expect(play(b.num(1))[0]).toContain("text");
    expect(play(b.text("jump"), { nodes: {} })).toEqual([
      "Only a node's own script can play its sounds.",
    ]);
  });
});

describe("names with spaces", () => {
  test("allow single inner spaces", () => {
    const program = b.program({ globals: [b.let("jump height", b.num(3), types.number)] });
    expect(messages(program)).toEqual([]);
  });

  test("reject leading digits, double spaces and other characters", () => {
    for (const name of ["1 up", "a  b", " a", "a b ", "a-b"]) {
      const program = b.program({ globals: [b.let(name, b.num(3), types.number)] });
      expect(messages(program)[0]).toContain("Use letters, digits, spaces and _");
    }
  });

  test("a spaced name and its underscore twin collide", () => {
    const program = b.program({
      functions: [b.fn("jump height", {}, types.void, []), b.fn("jump_height", {}, types.void, [])],
    });
    expect(messages(program)).toEqual(["There's already a function called `jump_height`."]);
    const locals = b.program({
      scripts: [b.onStart([b.let("my x", b.num(1)), b.let("my_x", b.num(2))])],
    });
    expect(messages(locals)).toEqual(['`my_x` already exists here. Use "set" to change it.']);
  });
});

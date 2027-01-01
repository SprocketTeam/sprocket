import { CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { describe, expect, test } from "vite-plus/test";
import {
  definitionOf,
  localsAt,
  signatureAt,
  symbolSource,
  type CodeSymbols,
} from "./intellisense.ts";

const symbols: CodeSymbols = {
  global: [
    { name: "score", kind: "variable", detail: "number", declared: true },
    { name: "items", kind: "variable", detail: "string[]", of: "[]", declared: true },
    { name: "Player", kind: "node", detail: "Sprite", of: "node:Player" },
    { name: "console", kind: "namespace", of: "console" },
    { name: "if", kind: "keyword" },
    { name: "speed", kind: "variable", detail: "number", declared: true, local: true },
    { name: "add", kind: "function", detail: "(a: number, b: number): number", declared: true },
    { name: "say", kind: "function", detail: "(...words: string[]): void" },
    { name: "Enemy", kind: "class", init: "(hp: number, name: string)" },
  ],
  types: [
    { name: "number", kind: "type" },
    { name: "Enemy", kind: "class" },
  ],
  members: new Map([
    ["[]", [{ name: "push", kind: "method" }]],
    ["node:Player", [{ name: "position", kind: "property", of: "Vector2" }]],
    ["Vector2", [{ name: "x", kind: "property" }]],
    ["console", [{ name: "log", kind: "method", detail: "(text)" }]],
    ["Hero", [{ name: "health", kind: "property" }]],
  ]),
  ownerOf: (name, cls) => (name === "this" ? cls : symbols.global.find((s) => s.name === name)?.of),
};

/** The labels offered with the caret at `|`, or null when nothing pops up. */
function complete(code: string, explicit = false) {
  const pos = code.indexOf("|");
  const doc = code.replace("|", "");
  const state = EditorState.create({ doc, selection: { anchor: pos } });
  const result = symbolSource(() => symbols)(
    new CompletionContext(state, pos, explicit),
  ) as CompletionResult | null;
  return result?.options.map((o) => o.label) ?? null;
}

describe("where completion shows", () => {
  test("names in code", () => {
    expect(complete("let total = sc|")).toContain("score");
    expect(complete("sc|")).toContain("Player");
  });

  test("not in strings or comments", () => {
    expect(complete('log("sc|")')).toBeNull();
    expect(complete("// sc|")).toBeNull();
    expect(complete("/* sc| */")).toBeNull();
    expect(complete("`hi sc|`")).toBeNull();
    expect(complete("`hi ${sc|}`")).toContain("score");
  });

  test("not where a name is declared", () => {
    expect(complete("function sc|")).toBeNull();
    expect(complete("let sc|")).toBeNull();
    expect(complete("const sc|")).toBeNull();
    expect(complete("class Ene|")).toBeNull();
    expect(complete("for (const it| of items) {}")).toBeNull();
  });

  test("not on any name a declaration makes", () => {
    expect(complete("let a = 1, sc|")).toBeNull();
    expect(complete('let a = "x, y", sc|')).toBeNull();
    expect(complete("let a = add(1, 2), sc|")).toBeNull();
    expect(complete("let a: Map<string, number> = m, sc|")).toBeNull();
    expect(complete("let a = 1, |", true)).toBeNull();
    expect(complete("const { x, sc|")).toBeNull();
    expect(complete("const { x: sc|")).toBeNull();
    expect(complete("const [first, sc|")).toBeNull();
    expect(complete("for (const [key, sc| of items) {}")).toBeNull();
  });

  test("on a declaration's values and defaults", () => {
    expect(complete("let a = sc|")).toContain("score");
    expect(complete("let a = 1, b = sc|")).toContain("score");
    expect(complete("const { x = sc|")).toContain("score");
    expect(complete("const { x } = sc|")).toContain("score");
    expect(complete("let a = 1;\nadd(sc|")).toContain("score");
    expect(complete("let a = 1\nsc|")).toContain("score");
  });

  test("not on a declaration's inputs, but on their types and defaults", () => {
    expect(complete("function add(a|")).toBeNull();
    expect(complete("function add(a: number, b|")).toBeNull();
    expect(complete("function add(a: n|")).toEqual(["number", "Enemy"]);
    expect(complete("function add(a = sc|")).toContain("score");
    expect(complete("add(sc|")).toContain("score");
  });

  test("not on a class's member names", () => {
    expect(complete("class Hero {\n  he|")).toBeNull();
    expect(complete("class Hero {\n  private he|")).toBeNull();
    expect(complete("class Hero {\n  health: n|")).toEqual(["number", "Enemy"]);
    expect(complete("class Hero {\n  heal(am|")).toBeNull();
    expect(complete("class Hero {\n  heal() {\n    sc|")).toContain("score");
  });

  test("not on an object's keys", () => {
    expect(complete("const p = { x|")).toBeNull();
    expect(complete("const p = { x: sc|")).toContain("score");
  });

  test("not after a number", () => {
    expect(complete("const n = 1.|")).toBeNull();
    expect(complete("const n = 1e|")).toBeNull();
  });

  test("members after a dot", () => {
    expect(complete("items.|")).toEqual(["push"]);
    expect(complete("console.l|")).toEqual(["log"]);
    expect(complete("Player.position.|")).toEqual(["x"]);
    expect(complete("class Hero {\n  heal() {\n    this.|")).toEqual(["health"]);
    expect(complete("score.|")).toBeNull();
  });

  test("words already in the file, outside strings", () => {
    expect(complete('let speedy = 1; "quickly"\nspe|')).toContain("speedy");
    expect(complete('"quickly"\nqui|')).not.toContain("quickly");
  });

  test("only classes after new", () => {
    expect(complete("const e = new E|")).toEqual(["Enemy"]);
  });
});

describe("go to definition", () => {
  const code = [
    "let score = 0;",
    "function add(amount: number) {",
    "  score += amount;",
    "}",
    "class Hero {",
    "  private health = 3;",
    "  heal(): void {}",
    "}",
  ].join("\n");

  test("finds variables, functions, classes and members", () => {
    expect(definitionOf(code, "score")).toBe(code.indexOf("score"));
    expect(definitionOf(code, "add")).toBe(code.indexOf("add"));
    expect(definitionOf(code, "Hero")).toBe(code.indexOf("Hero"));
    expect(definitionOf(code, "health")).toBe(code.indexOf("health"));
    expect(definitionOf(code, "heal")).toBe(code.indexOf("heal()"));
  });

  test("finds every name a declaration makes", () => {
    const more =
      'let a = "x, y", b = 2;\nconst { x, y: why = 1, ...rest } = p;\nfor (const [k, v] of m) {}';
    expect(definitionOf(more, "b")).toBe(more.indexOf("b ="));
    expect(definitionOf(more, "x")).toBe(more.indexOf("{ x") + 2);
    expect(definitionOf(more, "why")).toBe(more.indexOf("why"));
    expect(definitionOf(more, "y")).toBeNull();
    expect(definitionOf(more, "rest")).toBe(more.indexOf("rest"));
    expect(definitionOf(more, "v")).toBe(more.indexOf("v]"));
  });

  test("finds an input above where it's used", () => {
    const use = code.indexOf("amount;");
    expect(definitionOf(code, "amount", use)).toBe(code.indexOf("amount"));
  });

  test("skips names in strings and comments", () => {
    expect(definitionOf('// let score\n"let score"', "score")).toBeNull();
  });
});

/** The locals in scope at `|`, sorted. */
function locals(code: string) {
  return [...localsAt(code.replace("|", ""), code.indexOf("|"))].sort();
}

describe("locals in scope", () => {
  test("a function's inputs inside its body only", () => {
    expect(locals("function add(a: number, b = 2) {\n  |\n}")).toEqual(["a", "b"]);
    expect(locals("function add(a: number) {}\n|")).toEqual([]);
    expect(locals("class Hero {\n  heal(amount: number): void {\n    |")).toEqual(["amount"]);
    expect(locals("class Hero {\n  constructor(private hp: number) {\n    |")).toEqual(["hp"]);
  });

  test("lets declared above the caret in an enclosing block", () => {
    expect(locals("function f() {\n  let x = 1;\n  |\n  let y = 2;\n}")).toEqual(["x"]);
    expect(locals("function f() {\n  if (a) {\n    let inner = 1;\n  }\n  |")).toEqual([]);
    expect(locals("function f() {\n  const n = 1;\n  if (a) {\n    |")).toEqual(["n"]);
    expect(locals("function f() {\n  let x = 1;\n}\nfunction g() {\n  |")).toEqual([]);
  });

  test("arrow functions, with or without braces", () => {
    expect(locals("onFrame((delta) => {\n  |")).toEqual(["delta"]);
    expect(locals("onFrame((delta) => {\n});\n|")).toEqual([]);
    expect(locals("items.map(item => item + |)")).toEqual(["item"]);
    expect(locals("items.map((item) => item, |)")).toEqual([]);
    expect(locals("const f = (a: number): number => {\n  |")).toEqual(["a"]);
  });

  test("every name a declaration makes", () => {
    expect(locals("function f() {\n  let a = 1, b = 2;\n  |")).toEqual(["a", "b"]);
    expect(locals("function f() {\n  let a = g(1, 2), b = [3, 4];\n  |")).toEqual(["a", "b"]);
    expect(locals("function f() {\n  const { x, y: why, ...rest } = p;\n  |")).toEqual([
      "rest",
      "why",
      "x",
    ]);
    expect(locals("function f() {\n  const [first, , [second]] = list;\n  |")).toEqual([
      "first",
      "second",
    ]);
    expect(locals("function f() {\n  let a = 1\n  log(b, c)\n  |")).toEqual(["a"]);
    expect(locals("for (const [k, v] of m) {\n  |")).toEqual(["k", "v"]);
  });

  test("loops and catch", () => {
    expect(locals("for (const item of items) {\n  |")).toEqual(["item"]);
    expect(locals("for (let i = 0; i < 3; i++) {\n  |")).toEqual(["i"]);
    expect(locals("for (const item of items) {\n}\n|")).toEqual([]);
    expect(locals("for (const item of items) total += item;\n|")).toEqual([]);
    expect(locals("try {} catch (error) {\n  |")).toEqual(["error"]);
  });

  test("not from calls, conditions, strings or comments", () => {
    expect(locals("function f() {\n  if (ready) {\n    |")).toEqual([]);
    expect(locals("function f() {\n  log(a, b);\n  |")).toEqual([]);
    expect(locals('function f() {\n  // let x\n  "let y";\n  |')).toEqual([]);
  });

  test("completion leaves out locals not in scope", () => {
    expect(complete("function f() {\n  let speed = 1;\n  sp|")).toContain("speed");
    expect(complete("function f() {\n  let speed = 1;\n}\nsp|")).not.toContain("speed");
    expect(complete("function f(speed: number) {\n  sp|")).toContain("speed");
  });
});

/** The signature shown with the caret at `|`: its name and the input being typed. */
function signature(code: string) {
  const sig = signatureAt(code.replace("|", ""), code.indexOf("|"), symbols);
  return sig && { name: sig.symbol.name, active: sig.params[sig.active] ?? null };
}

describe("signature help", () => {
  test("the input being typed", () => {
    expect(signature("add(|")).toEqual({ name: "add", active: "a: number" });
    expect(signature("add(1, |")).toEqual({ name: "add", active: "b: number" });
    expect(signature("add(f(1, 2), |")).toEqual({ name: "add", active: "b: number" });
    expect(signature('add("a, b", |')).toEqual({ name: "add", active: "b: number" });
    expect(signature("add(1, 2, |")).toEqual({ name: "add", active: null });
    expect(signature("say(1, 2, |")).toEqual({ name: "say", active: "...words: string[]" });
    expect(signature("add([1, |")).toEqual({ name: "add", active: "a: number" });
  });

  test("a class's constructor after new", () => {
    expect(signatureAt("new Enemy(", 10, symbols)?.made).toBe(true);
    expect(signature("new Enemy(3, |")).toEqual({ name: "Enemy", active: "name: string" });
    expect(signature("Enemy(|")).toBeNull();
  });

  test("methods after a dot", () => {
    expect(signature("console.log(|")).toEqual({ name: "log", active: "text" });
  });

  test("not outside a call or on a declaration", () => {
    expect(signature("add(1)|")).toBeNull();
    expect(signature("if (|")).toBeNull();
    expect(signature("function add(|")).toBeNull();
    expect(signature("add(() => {\n  |")).toBeNull();
    expect(signature('add("|')).toBeNull();
    expect(signature("nothing(|")).toBeNull();
  });
});

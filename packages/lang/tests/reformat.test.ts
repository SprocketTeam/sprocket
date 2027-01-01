import { expect, test } from "vite-plus/test";
import type { Program, SceneInfo, Stmt } from "../src/ast.ts";
import type { CodeStyle } from "../src/language.ts";
import { parseTypeScript } from "../src/typescript/parse.ts";
import { printTypeScript } from "../src/typescript/print.ts";
import { reformatTypeScript } from "../src/typescript/reformat.ts";

const scene = {
  self: "Paddle",
  game: true,
  nodes: { Paddle: { type: "Sprite", props: {} } },
} as unknown as SceneInfo;
const context = { scene, className: "Paddle" };

function read(text: string, previous?: Program) {
  const result = parseTypeScript(text, { ...context, previous });
  if (result.problem) throw new Error(result.problem.message);
  return result.program;
}
const print = (program: Program, style?: CodeStyle) =>
  printTypeScript(program, undefined, scene, { className: "Paddle", style }).code;

const TYPED = `import { Sprite, isKeyDown, screenWidth } from "@sprocket/runtime";

export default class Paddle extends Sprite {
  public speed: number = 520;
  private playing: boolean = true;


  private update(delta: number) {
    if (!this.playing) return;

    // Left and right
    if (isKeyDown("ArrowLeft") || isKeyDown("A"))
      this.position.x = this.position.x - this.speed * delta;

    if (
      isKeyDown("ArrowRight") ||
      isKeyDown("D")
    ) {
      this.position.x = this.position.x + this.speed * delta;
      this.rotation = 5;
    }
    this.position.x = Math.max(52,   Math.min(screenWidth() - 52, this.position.x));
  }

  private helper(): void {
    this.speed = 1;
  }
}
`;

const body = (program: Program) => program.scripts[0]!.body;
const edited = (change: (body: Stmt[], program: Program) => void) => {
  const program = structuredClone(read(TYPED));
  change(body(program), program);
  return program;
};
const after = (change: (body: Stmt[], program: Program) => void, style?: CodeStyle) =>
  reformatTypeScript(TYPED, edited(change), { ...context, style });
const set = (id: string): Stmt => ({
  kind: "set",
  id,
  name: "speed",
  value: { kind: "number", id: `${id}v`, value: 7 },
});

test("text stays exactly as typed when only the ids changed", () => {
  expect(reformatTypeScript(TYPED, read(TYPED), context)).toBe(TYPED);
});

test("a changed block prints, and everything around it stays as typed", () => {
  const text = after((stmts) => {
    (stmts.at(-1) as Stmt & { kind: "setProp" }).value = { kind: "number", id: "n", value: 9 };
  });
  const [above, below] = TYPED.split(/this\.position\.x = Math\.max.*;/);
  expect(text).toBe(`${above!.replace(", screenWidth", "")}this.position.x = 9;${below}`);
});

test("a new block at the end of an `if` keeps the typed condition", () => {
  const text = after((stmts) => {
    (stmts.at(-2) as Stmt & { kind: "if" }).thenBody.push(set("new"));
  });
  expect(text).toBe(
    TYPED.replace("this.rotation = 5;\n", "this.rotation = 5;\n      this.speed = 7;\n"),
  );
});

test("a changed condition keeps an `if` without braces", () => {
  const text = after((stmts) => {
    (stmts[0] as Stmt & { kind: "if" }).condition = { kind: "boolean", id: "t", value: true };
  });
  expect(text).toBe(TYPED.replace("if (!this.playing) return;", "if (true) return;"));
});

test("a second block in an `if` without braces brings them back", () => {
  const text = after((stmts) => {
    const move = stmts.find((s, i) => i > 0 && s.kind === "if") as Stmt & { kind: "if" };
    move.thenBody.push(set("new"));
  });
  expect(text).toBe(
    TYPED.replace(
      /isKeyDown\("A"\)\)\n( +this.*;)\n/,
      'isKeyDown("A")) {\n$1\n      this.speed = 7;\n    }\n',
    ),
  );
});

test("a deleted block takes its own lines with it", () => {
  expect(after((stmts) => stmts.splice(0, 1))).toBe(
    TYPED.replace("    if (!this.playing) return;\n\n", ""),
  );
});

test("a new `if` is laid out like the others in the text", () => {
  const text = after((stmts) =>
    stmts.push({
      kind: "if",
      id: "if",
      condition: { kind: "boolean", id: "c", value: true },
      thenBody: [{ kind: "return", id: "r" }],
      elseBody: [],
    }),
  )!;
  expect(text).toContain("\n\n    if (true) return;\n  }");
});

test("a moved block keeps how it was typed", () => {
  const text = after((stmts) => stmts.unshift(stmts.pop()!))!;
  expect(text).toContain("Math.max(52,   Math.min(");
  expect(text.indexOf("Math.max")).toBeLessThan(text.indexOf("if (!this.playing) return;"));
});

test("a new variable goes after the others, and members keep their order and spacing", () => {
  const text = after((_, program) =>
    program.globals.push({
      kind: "let",
      id: "g",
      name: "lives",
      value: { kind: "number", id: "gv", value: 3 },
    }),
  )!;
  expect(text).toBe(
    TYPED.replace(
      "private playing: boolean = true;\n",
      "private playing: boolean = true;\n  private lives = 3;\n",
    ),
  );
});

test("a renamed variable changes only where it's used", () => {
  const program = read(TYPED.replaceAll("speed", "pace"), read(TYPED));
  expect(reformatTypeScript(TYPED, program, context)).toBe(TYPED.replaceAll("speed", "pace"));
});

test("a new import is added", () => {
  const text = after((stmts) =>
    stmts.splice(1, 0, { kind: "clone", id: "f" }, { kind: "subscene", id: "s", action: "next" }),
  )!;
  expect(text).toMatch(/import \{.*subscenes.*\}/);
  expect(text).toContain('isKeyDown("ArrowRight") ||\n');
});

test("text that doesn't read has nothing to keep", () => {
  expect(reformatTypeScript("class {", read(TYPED), context)).toBeUndefined();
});

test("the style spaces blocks apart and takes braces off short ifs, and reads back the same", () => {
  const program = read(TYPED);
  const text = print(program, {
    spaceBlocks: true,
    shortIfs: "mixed",
    semicolons: true,
    singleQuotes: false,
  });
  expect(text).toContain("    if (!this.playing) return;\n\n    // Left and right\n    if (");
  expect(text).toContain(
    '|| isKeyDown("A"))\n      this.position.x = this.position.x - this.speed * delta;\n\n    if (',
  );
  expect(text).toContain("this.rotation = 5;\n    }\n\n    this.position.x = Math");
  expect(print(read(text, program))).toBe(print(program));
});

test("new lines have the text's quotes, and semicolons only when it does", () => {
  const bare = TYPED.replaceAll(";", "").replaceAll('"', "'");
  const program = read(bare, read(TYPED));
  body(program).unshift(set("new"), {
    kind: "changeScene",
    id: "go",
    scene: "End",
  });
  const text = reformatTypeScript(bare, program, context)!;
  expect(text).toContain("    this.speed = 7\n    loadScene('End')\n");
  expect(text).not.toMatch(/[;"]/);
});

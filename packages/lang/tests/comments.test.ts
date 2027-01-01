import { describe, expect, it } from "vite-plus/test";
import { types, type Program } from "../src/ast.ts";
import { b } from "../src/build.ts";
import { check } from "../src/check.ts";
import { parseTypeScript } from "../src/typescript/parse.ts";
import { printTypeScript } from "../src/typescript/print.ts";
import { reformatTypeScript } from "../src/typescript/reformat.ts";

const scene = {
  self: "Hero",
  game: true,
  nodes: { Hero: { type: "Sprite", props: {}, signals: {} } },
};
const options = { scene, className: "Hero" };

const TEXT = `import { Sprite } from "@sprocket/runtime";
// import { playerNumbers } from "@sprocket/networking";

export default class Hero extends Sprite {
  // private old: number = 1;

  // About the score.
  private score: number = 0;

  // private jump() {
  //   return 1;
  // }
  private run(): void {
    this.score = 1;
    return;
    // this.score = 2;
  }

  /* Starts the game. */
  private start() {
    this.run();
  }

  // the end
}

// after it all
`;

it("reads the old name of loadScene, and prints the new one", () => {
  const { code } = printTypeScript(
    read(
      'export default class Hero extends Sprite {\n  private start() {\n    changeScene("End");\n  }\n}',
    ),
    undefined,
    scene,
    options,
  );
  expect(code).toContain('loadScene("End");');
  expect(code).toContain('import { Sprite, loadScene } from "@sprocket/runtime";');
});

it("warns about playUntilDone without await, and reads it as play", () => {
  const text = (call: string) =>
    `export default class Hero extends Sprite {\n  private async start() {\n    ${call};\n  }\n}`;
  const loose = parseTypeScript(text('this.audio.playUntilDone("jump")'), options);
  if (loose.problem) throw new Error(loose.problem.message);
  expect(loose.warnings).toMatchObject([{ fix: { insert: "await " } }]);
  expect(loose.program.scripts[0]!.body[0]).toMatchObject({ kind: "playSound", wait: false });
  const awaited = parseTypeScript(text('await this.audio.playUntilDone("jump")'), options);
  expect(awaited).not.toHaveProperty("warnings");
});

it("a function can't hide a method every node of the class has", () => {
  const button = {
    self: "Play",
    game: true,
    nodes: { Play: { type: "Button", props: {}, signals: {}, methods: ["grabFocus"] } },
  };
  const program = b.program({
    functions: [b.fn("grabFocus", {}, types.void, [b.do(b.call("grabFocus"))])],
  });
  expect(check(program, button).diagnostics.map((d) => d.message)).toEqual([
    "Every Button already has `grabFocus`, so a function can't have that name. Pick a different one, and call `this.grabFocus` from it.",
  ]);
});

const read = (text: string, previous?: Program) => {
  const result = parseTypeScript(text, { ...options, previous });
  if (result.problem) throw new Error(result.problem.message);
  return result.program;
};

describe("comments in the text", () => {
  it("can go anywhere, and only a block comment is about an event or function", () => {
    const program = read(TEXT);
    const [score] = program.globals;
    const [run] = program.functions;
    const [start] = program.scripts;
    expect(program.notes).toEqual({
      [score!.id]: "About the score.",
      [start!.id]: "Starts the game.",
    });
    expect(program.comments).toEqual({
      top: 'import { playerNumbers } from "@sprocket/networking";',
      [score!.id]: "private old: number = 1;",
      [run!.id]: "private jump() {\n  return 1;\n}",
      [`after:${run!.body[1]!.id}`]: "this.score = 2;",
      end: "the end",
      bottom: "after it all",
    });
  });

  it("read back the same after printing", () => {
    const program = read(TEXT);
    const { code } = printTypeScript(program, undefined, scene, options);
    expect(read(code, program)).toEqual(program);
  });

  it("stay as typed when something else changes", () => {
    const program = read(TEXT);
    const changed = structuredClone(program);
    changed.globals[0]!.value = { kind: "number", id: "n", value: 5 };
    expect(reformatTypeScript(TEXT, changed, options)).toBe(
      TEXT.replace("score: number = 0", "score: number = 5"),
    );
  });

  it("over several lines, about a function, come back whole", () => {
    const program = read(TEXT);
    program.notes = { [program.functions[0]!.id]: "One */ two\nThree" };
    const { code } = printTypeScript(program, undefined, scene, options);
    expect(code).toContain("  /*\n   * One * / two\n   * Three\n   */\n  private run()");
    expect(read(code, program).notes).toEqual({ [program.functions[0]!.id]: "One * / two\nThree" });
  });
});

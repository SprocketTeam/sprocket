import { describe, expect, it } from "vite-plus/test";
import type { Program, Stmt } from "../src/ast.ts";
import { b } from "../src/build.ts";
import { check } from "../src/check.ts";
import { Runtime } from "../src/interpreter.ts";
import { parseTypeScript } from "../src/typescript/parse.ts";
import { printTypeScript } from "../src/typescript/print.ts";
import { printPython } from "../src/python/print.ts";

const off = (stmt: Stmt): Stmt => ({ ...stmt, disabled: true });
const say = (text: string) => b.do(b.call("print", b.text(text)));
const onStart = (...body: Stmt[]) => b.program({ scripts: [b.onStart(body)] });

function run(program: Program) {
  const lines: string[] = [];
  const runtime = new Runtime(program, { print: (text) => lines.push(text) });
  runtime.start();
  runtime.tick(0);
  return lines;
}

const without = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value, (key, v: unknown) => (key === "id" ? undefined : v)));

/** What the text reads back as, after `edit` changes it. */
function reread(program: Program, edit = (code: string) => code) {
  const result = parseTypeScript(edit(printTypeScript(program).code), { previous: program });
  if (result.problem) throw new Error(result.problem.message);
  return result.program;
}

describe("disabled blocks", () => {
  it("don't run, with everything inside them", () => {
    const program = onStart(
      say("a"),
      off(say("b")),
      off(b.if(b.bool(true), [say("c")])),
      b.if(b.bool(true), [off(say("d")), say("e")]),
    );
    expect(run(program)).toEqual(["a", "e"]);
  });

  it("have no problems, but a block that needs one does", () => {
    const missing = b.do(b.call("print", b.hole()));
    expect(check(onStart(off(missing))).diagnostics).toEqual([]);
    expect(check(onStart(missing)).diagnostics).toHaveLength(1);
    const declared = b.let("x", b.num(1));
    const uses = b.do(b.call("print", b.call("toText", b.v("x"))));
    expect(check(onStart(off(declared), uses)).diagnostics).toHaveLength(1);
    expect(check(onStart(off(missing))).scopes.has(missing.id)).toBe(true);
  });

  it("print as comments, and leave out imports only they need", () => {
    const program = onStart(
      off(b.if(b.bool(true), [say("in")])),
      off(b.do(b.call("wait", b.num(1)))),
      say("on"),
    );
    const { code } = printTypeScript(program);
    expect(code).toContain('  // if (true) {\n  //   console.log("in");\n  // }\n');
    expect(code).toContain('\n  console.log("on");');
    expect(code).not.toMatch(/import .*wait/);
    const python = printPython(onStart(off(say("in")))).code;
    expect(python).toContain('    # print("in")\n    pass');
  });

  it("read back from text as the same disabled blocks", () => {
    const inner = off(say("inner"));
    const program = onStart(
      b.comment("Note"),
      off(say("one")),
      off(b.if(b.bool(true), [say("in"), inner], [say("else")])),
      off(b.let("x", b.num(1))),
      say("on"),
    );
    program.notes = { [program.scripts[0]!.body[1]!.id]: "why it is off" };
    expect(reread(program)).toEqual(program);
    const edited = reread(program, (code) => code.replace('"on"', '"changed"'));
    expect(without(edited.scripts[0]!.body.slice(0, 4))).toEqual(
      without(program.scripts[0]!.body.slice(0, 4)),
    );
    expect(run(edited)).toContain("changed");
  });

  it("run again when their slashes are taken out, and are a comment once changed", () => {
    const program = onStart(off(say("one")), say("two"));
    const on = reread(program, (code) => code.replace("// console", "console"));
    expect(on.scripts[0]!.body[0]!.disabled).toBeUndefined();
    const changed = reread(program, (code) => code.replace('"one"', '"one!"'));
    expect(changed.scripts[0]!.body[0]).toMatchObject({
      kind: "comment",
      text: 'console.log("one!");',
    });
  });

  it("don't turn an else into an else if", () => {
    const program = onStart(b.if(b.bool(true), [say("a")], [off(b.if(b.bool(false), [say("b")]))]));
    expect(printTypeScript(program).code).toContain("} else {\n    // if (false) {");
    expect(reread(program)).toEqual(program);
  });

  it("turn off a whole event, with its signal", () => {
    const scene = {
      self: "Hud",
      game: true,
      nodes: {
        Hud: { type: "Container", props: {}, signals: {} },
        Play: { type: "Button", props: {}, signals: {} },
      },
    };
    const pressed = {
      ...b.onStart([say("in"), off(say("inner"))]),
      event: { kind: "signal" as const, node: "Play", signal: "pressed", params: [] },
    };
    const program = b.program({
      scripts: [{ ...pressed, disabled: true }, b.onStart([say("on")])],
    });
    program.notes = { [pressed.id]: "why it is off" };
    expect(check(b.program({ scripts: [pressed] }), scene).diagnostics).toHaveLength(1);
    expect(check(program, scene).diagnostics).toEqual([]);
    expect(run(program)).toEqual(["on"]);
    for (const options of [{}, { className: "Hud" }]) {
      const { code } = printTypeScript(program, undefined, scene, options);
      expect(code).toContain("// /* why it is off */\n");
      expect(code).toContain('//   // console.log("inner");');
      expect(code).not.toMatch(/import .*(Play|\bon\b)/);
      const back = parseTypeScript(code, { previous: program, scene, ...options });
      expect(back).toMatchObject({ program });
    }
    expect(printPython(program).code).toContain("# @on(Play.pressed)");
  });
});

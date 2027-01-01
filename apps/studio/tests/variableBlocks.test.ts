import * as Blockly from "blockly/core";
import { b, check, types, type Program } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { registerBlocks, setEditorHooks, styleVariable } from "../src/blocks/definitions.ts";
import { programToState, stateToProgram, type WorkspaceState } from "../src/blocks/serialize.ts";
import { completionsAt, rank } from "../src/blocks/completion.ts";
import { missingVariable, newVariable, statementAround } from "../src/blocks/createMissing.ts";
import { editableVariable } from "../src/blocks/variables.ts";
import { createMissingVariable, missingType, saveVariable } from "../src/project/refactor.ts";

registerBlocks();

function canvasOf(program: Program) {
  const canvas = new Blockly.Workspace();
  setEditorHooks(canvas, {
    fillSlot: () => {},
    openDropdown: () => {},
    program: () => program,
    scene: () => ({ nodes: {} }),
  });
  Blockly.serialization.workspaces.load(programToState(program, {}), canvas);
  for (const v of canvas.getBlocksByType("sp_var")) styleVariable(v);
  const read = () =>
    stateToProgram(Blockly.serialization.workspaces.save(canvas) as WorkspaceState, program)
      .program;
  return { canvas, read };
}

const onFrame = (...body: Program["scripts"][number]["body"]) => ({
  id: "frame",
  event: { kind: "frame" as const },
  body,
});
const print = (name: string) => b.do(b.call("print", b.v(name)));
const styleOf = (canvas: Blockly.Workspace, name: string) =>
  canvas
    .getBlocksByType("sp_var")
    .find((v) => v.getFieldValue("NAME") === name)!
    .getStyleName();

describe("variables from events", () => {
  const program = saveVariable(b.program({ scripts: [onFrame(print("delta"), print("score"))] }), {
    name: "score",
    type: types.number,
  });

  test("have the event's color, and others don't", () => {
    const { canvas } = canvasOf(program);
    expect(styleOf(canvas, "delta")).toBe("event");
    expect(styleOf(canvas, "score")).toBe("variable");
  });

  test("keep it when dragged out", () => {
    const { canvas } = canvasOf(program);
    const loose = Blockly.serialization.blocks.append(
      { type: "sp_var", fields: { NAME: "delta" } },
      canvas,
    );
    styleVariable(loose);
    expect(loose.getStyleName()).toBe("event");
  });

  test("have it in the block menu", () => {
    const set = completionsAt(program, check(program), {
      kind: "statement",
      position: "frame:body",
    });
    const item = (query: string) => rank(set, query, [])[0]!;
    const all = JSON.stringify(set.items.concat(item("set score to delta")));
    expect(all).toContain('"NAME":"delta"},"extraState":{"from":"event"}');
    expect(all).not.toContain('"NAME":"score"},"extraState":{"from":"event"}');
  });
});

describe("variables from function inputs", () => {
  const steer = {
    kind: "method" as const,
    id: "m",
    name: "steer",
    params: [{ name: "angle", type: types.number }],
    returns: types.void,
    body: [print("angle")],
    access: "public" as const,
    static: false,
  };
  const move = b.fn("move", { dx: types.number }, types.void, [print("dx")]);
  const program = b.program({
    functions: [move],
    classes: [{ id: "c", name: "Ship", members: [steer] }],
  });

  test("have the function's color, in functions and in methods", () => {
    const { canvas } = canvasOf(program);
    expect(styleOf(canvas, "dx")).toBe("function");
    expect(styleOf(canvas, "angle")).toBe("function");
  });

  test("have it in the block menu", () => {
    for (const [position, name] of [
      ["m:body", "angle"],
      [`${move.id}:body`, "dx"],
    ]) {
      const set = completionsAt(program, check(program), {
        kind: "statement",
        position: position!,
      });
      expect(JSON.stringify(set.items.concat(rank(set, `print ${name}`, []))), name).toContain(
        `"NAME":"${name}"},"extraState":{"from":"function"}`,
      );
    }
  });
});

describe("a variable's block", () => {
  const made = (type: Parameters<typeof saveVariable>[1]["type"]) =>
    saveVariable(b.program({}), { name: "ready", type });

  test("shows its type and comes back the same", () => {
    const program = made(types.boolean);
    const { canvas, read } = canvasOf(program);
    const [block] = canvas.getBlocksByType("sp_global");
    expect(block!.getField("TYPE")?.getText()).toBe("boolean");
    expect(read().globals).toEqual(program.globals);
  });

  test("starts over with a value of the type picked", () => {
    const { canvas, read } = canvasOf(made(types.number));
    const field = canvas.getBlocksByType("sp_global")[0]!.getField("TYPE") as unknown as {
      pick(value: string): void;
    };
    field.pick(JSON.stringify(types.boolean));
    expect(read().globals[0]).toMatchObject({
      type: types.boolean,
      value: { kind: "boolean", value: false },
    });
  });

  test("Edit Variable finds what each block names", () => {
    const program = saveVariable(
      b.program({
        scripts: [
          b.onStart([b.let("local", b.num(1)), print("local"), b.set("score", b.num(2))]),
          onFrame(print("delta")),
        ],
      }),
      { name: "score", type: types.number },
    );
    const { canvas } = canvasOf(program);
    const shared = (name: string) => name === "score";
    const target = (name: string, type: string) =>
      editableVariable(
        canvas.getBlocksByType(type).find((v) => v.getFieldValue("NAME") === name),
        shared,
      );
    expect(target("score", "sp_set")).toEqual({ name: "score" });
    expect(target("score", "sp_global")).toEqual({ name: "score" });
    const local = canvas.getBlocksByType("sp_let")[0]!.getField("NAME");
    expect(target("delta", "sp_var")).toBeUndefined();
    expect(target("local", "sp_var")).toHaveProperty("field", local);
  });
});

test("true and false are found as boolean", () => {
  const program = b.program({});
  const set = completionsAt(program, check(program), { kind: "top" });
  for (const query of ["boolean", "true/false"])
    expect(rank(set, query, []).map((c) => c.key)).toContain("lit:true");
});

describe("a variable that nothing makes", () => {
  const program = b.program({
    globals: [b.let("score", b.num(0))],
    scripts: [
      onFrame(
        b.do(b.call("wait", b.v("pause"))),
        print("score"),
        b.set("title", b.text("Hi")),
        print("delta"),
      ),
    ],
  });
  const named = (canvas: Blockly.Workspace, name: string) =>
    canvas.getAllBlocks(false).find((block) => block.getFieldValue("NAME") === name)!;

  test("is known by its block, but not one that's made or handed over", () => {
    const { canvas } = canvasOf(program);
    expect(missingVariable(named(canvas, "pause"))).toBe("pause");
    expect(missingVariable(named(canvas, "title"))).toBe("title");
    expect(
      missingVariable(
        canvas.getBlocksByType("sp_var").find((v) => v.getFieldValue("NAME") === "score"),
      ),
    ).toBeUndefined();
    expect(missingVariable(named(canvas, "delta"))).toBeUndefined();
    expect(statementAround(named(canvas, "pause"))?.type).toBe("sp_call_statement");
  });

  test("is made with the type its slot or its value has", () => {
    const { canvas } = canvasOf(program);
    expect(newVariable(named(canvas, "pause"), "pause", "local")).toMatchObject({
      type: "sp_let",
      fields: { NAME: "pause" },
      inputs: { VALUE: { shadow: { type: "sp_number" } } },
    });
    expect(newVariable(named(canvas, "title"), "title", "saved")).toMatchObject({
      type: "sp_global",
      extraState: { type: types.text, saved: true },
      inputs: { VALUE: { shadow: { type: "sp_text" } } },
    });
  });

  test("can be made from its problem, without the canvas", () => {
    const checked = check(program);
    expect(checked.diagnostics.flatMap((d) => d.missingVariable ?? [])).toEqual(["pause", "title"]);
    const wait = program.scripts[0]!.body[0]!;
    const type = missingType(program, "pause", { nodes: {} });
    expect(type).toEqual(types.number);
    const local = createMissingVariable(program, "pause", "local", type, wait.id)!;
    expect(local.program.scripts[0]!.body.slice(0, 2)).toMatchObject([
      { kind: "let", id: local.id, name: "pause", value: { kind: "number", value: 0 } },
      { id: wait.id },
    ]);
    expect(check(local.program).diagnostics.some((d) => d.missingVariable === "pause")).toBe(false);
    const text = missingType(program, "title", { nodes: {} });
    const saved = createMissingVariable(program, "title", "saved", text)!;
    expect(saved.program.globals.at(-1)).toMatchObject({
      name: "title",
      type: types.text,
      saved: true,
    });
    expect(createMissingVariable(program, "pause", "local", type, "nowhere")).toBeNull();
  });
});

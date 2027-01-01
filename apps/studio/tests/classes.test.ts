import * as Blockly from "blockly/core";
import { b, check, parseTypeScript, types, type Program } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { registerBlocks } from "../src/blocks/definitions.ts";
import { completionsAt } from "../src/blocks/completion.ts";
import { migrateProject } from "../src/project/migrate.ts";
import { allNodes, createNode } from "../src/project/model.ts";
import { oneScene, attach, scriptOn } from "./project.ts";
import { programToState, stateToProgram, type WorkspaceState } from "../src/blocks/serialize.ts";

registerBlocks();

function zoo(): Program {
  const animal = b.class("Animal", [
    b.classField("count", types.number, b.num(0), { static: true }),
    b.classField("name", types.text, undefined, { access: "protected" }),
    b.ctor({ name: types.text }, [
      b.setField(b.this(), "name", b.v("name")),
      b.setStatic("Animal", "count", b.op(b.static("Animal", "count"), "+", b.num(1))),
    ]),
    b.method("speak", { times: types.number }, types.text, [b.return(b.field(b.this(), "name"))]),
    b.method("make", {}, types.instance("Animal"), [b.return(b.new("Animal", b.text("?")))], {
      static: true,
    }),
  ]);
  const dog = b.class("Dog", [b.ctor({ name: types.text }, [b.super(b.v("name"))])], "Animal");
  return b.program({
    classes: [animal, dog],
    scripts: [
      b.onStart([
        b.let("pet", b.new("Dog", b.text("Rex")), types.instance("Animal")),
        b.do(b.call("print", b.callMethod(b.v("pet"), "speak", b.num(2)))),
        b.do(b.callMethod(b.v("pet"), "speak", b.num(1))),
        b.do(b.callStatic("Animal", "make")),
      ]),
    ],
  });
}

describe("classes as blocks", () => {
  test("round-trip through the serializer", () => {
    const program = zoo();
    expect(check(program).diagnostics).toEqual([]);
    const { program: read, loose } = stateToProgram(programToState(program), program);
    expect(read).toEqual(program);
    expect(loose).toEqual([]);
  });

  test("put each class on the canvas as a hat with its members under it", () => {
    const tops = programToState(zoo()).blocks!.blocks;
    expect(tops.map((t) => t.type)).toEqual(["sp_class", "sp_class", "sp_when_started"]);
    expect(tops[1]!.extraState).toEqual({ extends: "Animal" });
    expect(tops[0]!.next!.block!.fields).toEqual({
      MODIFIERS: "public static",
      NAME: "count",
      TYPE: JSON.stringify(types.number),
    });
  });

  test("load and save in Blockly without losing anything", () => {
    const program = zoo();
    const workspace = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(programToState(program), workspace);
    const saved = Blockly.serialization.workspaces.save(workspace) as WorkspaceState;
    expect(stateToProgram(saved, program).program).toEqual(program);
  });

  test("members only connect to members, and a stray one isn't read as a statement", () => {
    const workspace = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(programToState(zoo()), workspace);
    const field = workspace.getBlocksByType("sp_class_field", false)[0]!;
    expect(field.previousConnection!.getCheck()).toEqual(["member"]);
    const state = programToState(zoo());
    const script = state.blocks!.blocks[2]!;
    script.next = { block: { ...state.blocks!.blocks[0]!.next!.block!, next: undefined } };
    expect(stateToProgram(state).program.scripts[0]!.body).toEqual([]);
  });

  test("offer members under a class, and `this` inside a method", () => {
    const program = zoo();
    const checked = check(program);
    const animal = program.classes![0]!;
    const members = completionsAt(program, checked, {
      kind: "statement",
      position: `${animal.id}:body`,
    });
    expect(members.items.map((c) => c.label)).toEqual([
      "public field",
      "public method",
      "public static field",
      "public static method",
    ]);
    const speak = animal.members[3]!;
    const inside = completionsAt(program, checked, {
      kind: "statement",
      position: `${speak.id}:body`,
    });
    expect(inside.items.map((c) => c.label)).toContain("set this.name to ()");
  });

  test("super, readonly, and abstract survive a trip through Blockly, and are offered", () => {
    const read = parseTypeScript(`abstract class Shape {
  public static readonly sides: number = 4;
  public abstract area(scale: number): number;
  public describe(): string {
    return "shape";
  }
}

class Square extends Shape {
  public area(scale: number): number {
    return scale;
  }
  public describe(): string {
    return super.describe();
  }
}
`);
    if (read.problem) throw new Error(read.problem.message);
    const { program } = read;
    const checked = check(program);
    expect(checked.diagnostics).toEqual([]);
    const workspace = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(programToState(program), workspace);
    const [abstract, plain] = workspace.getBlocksByType("sp_method", true);
    expect(abstract!.getInput("BODY")).toBeNull();
    expect(plain!.getInput("BODY")).not.toBeNull();
    const saved = Blockly.serialization.workspaces.save(workspace) as WorkspaceState;
    expect(stateToProgram(saved, program).program).toEqual(program);

    const labels = (position: string) =>
      completionsAt(program, checked, { kind: "statement", position }).items.map((c) => c.label);
    const [shape, square] = program.classes!;
    expect(labels(`${shape!.id}:body`)).toContain("public abstract method");
    expect(labels(`${square!.id}:body`)).not.toContain("public abstract method");
    const inside = labels(`${square!.members[1]!.id}:body`);
    expect(inside).toContain("super.describe()");
    expect(inside).not.toContain("super.area(scale)");
  });

  test("survive project migration", () => {
    const program = zoo();
    const node = { ...createNode("Container", "App") };
    attach(node, { id: "s", name: "App", program });
    const migrated = migrateProject(oneScene(node));
    const app = allNodes(migrated.scenes[0]!.root).find((n) => n.name === "App" && n.scripts)!;
    expect(scriptOn(migrated, app).program).toEqual(program);
  });

  test("a program without classes puts nothing new on the canvas", () => {
    const program = b.program({ scripts: [b.onStart([])] });
    const { program: read } = stateToProgram(programToState(program), program);
    expect(read).toEqual(program);
    expect("classes" in read).toBe(false);
  });
});

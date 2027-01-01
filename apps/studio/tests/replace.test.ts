import {
  check,
  registerExtension,
  types,
  unregisterExtension,
  type Expr,
  type Extension,
  type Program,
  type Stmt,
} from "@sprocket/lang";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import type { DraftNode } from "../src/project/scriptFiles.ts";
import { lifted } from "./project.ts";
import {
  allScripts,
  createNode,
  emptyProgram,
  type Project,
  type SceneNode,
} from "../src/project/model.ts";
import {
  findPropMatches,
  findSceneNameMatches,
  replaceProps,
  searchPattern,
} from "../src/project/propSearch.ts";
import { replaceCounting, replaceInScripts } from "../src/project/scriptReplace.ts";

const text = (id: string, value: string): Expr => ({ kind: "text", id, value });
const num = (id: string, value: number): Expr => ({ kind: "number", id, value });
const say = (id: string, value: Expr): Stmt => ({
  kind: "setProp",
  id,
  node: "Hero",
  name: "layer",
  value,
});

function projectWith(program: Program, extra: Partial<SceneNode> = {}): Project {
  const hero: DraftNode = {
    ...createNode("Sprite", "Hero"),
    props: { layer: "Background1", rotation: 100 },
    scripts: [{ id: "s1", name: "Hero", program }],
    ...extra,
  };
  return lifted({
    schema: 2,
    name: "Test",
    scenes: [
      {
        id: "a",
        name: "Main",
        root: { ...createNode("Group2D", "Main"), children: [hero] },
        settings: {},
      },
      { id: "b", name: "Other", root: null, settings: {} },
    ],
    settings: {},
  });
}

const programOf = (project: Project) => allScripts(project)[0]!.script.program;
const pattern = (query: string, options = {}) => searchPattern(query, options)!;

describe("replacing in scripts", () => {
  const program: Program = {
    ...emptyProgram(),
    scripts: [
      {
        id: "e",
        event: { kind: "started" },
        body: [
          say("one", text("t1", "Background1")),
          say("two", text("t2", "Background1")),
          { kind: "comment", id: "c", text: "Background1 is the sky" },
          { kind: "setProp", id: "n", node: "Hero", name: "x", value: num("n1", 100) },
        ],
      },
    ],
  };

  test("changes text literals, comments and number blocks as one change", () => {
    const next = replaceInScripts(projectWith(program), {
      pattern: pattern("Background1"),
      replacement: "All Backgrounds",
    });
    const [body] = programOf(next).scripts.map((s) => s.body);
    expect(
      body!.map((s) =>
        s.kind === "setProp"
          ? (s.value as { value: unknown }).value
          : (s as { text?: string }).text,
      ),
    ).toEqual(["All Backgrounds", "All Backgrounds", "All Backgrounds is the sky", 100]);
  });

  test("a number block takes only a number", () => {
    const project = projectWith(program);
    expect(replaceInScripts(project, { pattern: pattern("100"), replacement: "abc" })).toBe(
      project,
    );
    const next = replaceInScripts(project, { pattern: pattern("100"), replacement: "250" });
    const stmt = programOf(next).scripts[0]!.body[3] as Extract<Stmt, { kind: "setProp" }>;
    expect(stmt.value).toMatchObject({ kind: "number", value: 250 });
  });

  test("one block only, when the line's block is named", () => {
    const next = replaceInScripts(projectWith(program), {
      pattern: pattern("Background1"),
      replacement: "Far",
      ownerId: "two",
    });
    const body = programOf(next).scripts[0]!.body as Extract<Stmt, { kind: "setProp" }>[];
    expect([body[0]!.value, body[1]!.value]).toMatchObject([
      { value: "Background1" },
      { value: "Far" },
    ]);
    expect(programOf(next).scripts[0]!.body[2]).toMatchObject({ text: "Background1 is the sky" });
  });

  test("renames shared variables and functions through the rename code", () => {
    const withNames: Program = {
      ...emptyProgram(),
      globals: [{ kind: "let", id: "g", name: "score", value: num("v", 0), public: true }],
      functions: [{ id: "f", name: "addScore", params: [], returns: { kind: "void" }, body: [] }],
      scripts: [
        {
          id: "e",
          event: { kind: "started" },
          body: [
            { kind: "set", id: "s", name: "score", value: num("w", 1) },
            { kind: "expr", id: "x", expr: { kind: "call", id: "k", name: "addScore", args: [] } },
          ],
        },
      ],
    };
    const project = projectWith(withNames, { fields: { s1: { score: 7 } } });
    const next = replaceInScripts(project, { pattern: pattern("score"), replacement: "points" });
    const out = programOf(next);
    expect(out.globals[0]!.name).toBe("points");
    expect(out.functions[0]!.name).toBe("addpoints");
    expect(out.scripts[0]!.body[0]).toMatchObject({ kind: "set", name: "points" });
    expect(next.scenes[0]!.root!.children[0]!.fields).toEqual({ s1: { points: 7 } });
    const bad = replaceInScripts(project, { pattern: pattern("score"), replacement: "my-score" });
    expect(programOf(bad).globals[0]!.name).toBe("score");
    const spaced = replaceInScripts(project, {
      pattern: pattern("score"),
      replacement: "my score",
    });
    expect(programOf(spaced).globals[0]!.name).toBe("my score");
    const back = replaceInScripts(spaced, { pattern: pattern("my_score"), replacement: "score" });
    expect(programOf(back).globals[0]!.name).toBe("score");
  });
});

describe("replacing in nodes and scenes", () => {
  const program = emptyProgram();

  test("finds number props and public variable values", () => {
    const project = projectWith(program, { fields: { s1: { label: "Score: 10", speed: 5 } } });
    const found = findPropMatches(project, pattern("10"));
    expect(found.map((r) => r.matches.map((m) => m.label))).toEqual([["rotation", "label"]]);
    expect(findPropMatches(project, pattern("100"))[0]!.matches[0]).toMatchObject({
      key: "rotation",
      text: "100",
    });
  });

  test("a number takes only a number, and stays one", () => {
    const project = projectWith(program, { fields: { s1: { speed: 5 } } });
    expect(replaceProps(project, pattern("100"), "abc")).toBe(project);
    expect(replaceProps(project, pattern("5"), "x")).toBe(project);
    const next = replaceProps(project, pattern("5"), "9");
    expect(next.scenes[0]!.root!.children[0]!.fields).toEqual({ s1: { speed: 9 } });
    const rotation = replaceProps(project, pattern("100"), "50");
    expect(rotation.scenes[0]!.root!.children[0]!.props.rotation).toBe(50);
  });

  test("renames scenes and what scripts call them", () => {
    const withChange: Program = {
      ...emptyProgram(),
      scripts: [
        {
          id: "e",
          event: { kind: "started" },
          body: [{ kind: "changeScene", id: "cs", scene: "Other" }],
        },
      ],
    };
    const project = projectWith(withChange);
    expect(findSceneNameMatches(project, pattern("other")).map((r) => r.scene.name)).toEqual([
      "Other",
    ]);
    const next = replaceProps(project, pattern("Other"), "Level 2");
    expect(next.scenes[1]!.name).toBe("Level 2");
    expect(programOf(next).scripts[0]!.body[0]).toMatchObject({ scene: "Level 2" });
    expect(replaceProps(project, pattern("Other"), "Main")).toBe(project);
  });
});

const gear: Extension = {
  id: "test.gear",
  name: "Gear",
  version: "1.0.0",
  publisher: "Test",
  description: "",
  repository: "",
  color: "#000",
  module: "./gear",
  permissions: ["blocks"],
  contributes: {},
  blocks: [
    {
      opcode: "drive",
      kind: "statement",
      text: "drive [MODE] as [LABEL]",
      icon: "gamepad",
      doc: "",
      fields: {
        MODE: {
          type: "text",
          default: "fast",
          options: [
            { label: "Fast", value: "fast" },
            { label: "Slow", value: "slow" },
          ],
        },
        LABEL: { type: "text", default: "" },
      },
      print: { code: "drive({MODE}, {LABEL})" },
    },
  ],
  behaviors: {},
};

describe("replacing what scripts name", () => {
  beforeAll(() => registerExtension(gear));
  afterAll(() => unregisterExtension("test.gear"));

  const v = (id: string, name: string): Expr => ({ kind: "var", id, name });
  const body = (project: Project) => programOf(project).scripts[0]!.body;

  test("an extension block's dropdown takes only one of its values", () => {
    const program: Program = {
      ...emptyProgram(),
      scripts: [
        {
          id: "e",
          event: { kind: "started" },
          body: [
            {
              kind: "extension",
              id: "d",
              extension: "test.gear",
              block: "drive",
              fields: { MODE: "fast", LABEL: "fast car" },
              args: [],
              body: [],
            },
          ],
        },
      ],
    };
    const project = projectWith(program);
    const slow = replaceCounting(project, { pattern: pattern("fast"), replacement: "slow" });
    expect(body(slow.project)[0]).toMatchObject({ fields: { MODE: "slow", LABEL: "slow car" } });
    expect(slow.skipped).toBe(0);
    const zoom = replaceCounting(project, { pattern: pattern("fast"), replacement: "zoom" });
    expect(body(zoom.project)[0]).toMatchObject({ fields: { MODE: "fast", LABEL: "zoom car" } });
    expect(zoom.skipped).toBe(1);
    const label = replaceInScripts(project, {
      pattern: pattern("^fast$", { regex: true }),
      replacement: "Slow",
      regex: true,
    });
    expect(body(label)[0]).toMatchObject({ fields: { MODE: "slow" } });
  });

  const method = (id: string, name: string) => ({
    kind: "method" as const,
    id,
    name,
    params: [],
    returns: types.void,
    body: [],
    access: "public" as const,
    static: false,
  });
  const zoo: Program = {
    ...emptyProgram(),
    classes: [
      {
        id: "A",
        name: "Animal",
        members: [
          {
            kind: "field",
            id: "legs",
            name: "legs",
            type: types.number,
            value: num("lv", 4),
            access: "public",
            static: false,
          },
          method("speak", "speak"),
        ],
      },
      { id: "D", name: "Dog", extends: "Animal", members: [method("speak2", "speak")] },
    ],
    scripts: [
      {
        id: "e",
        event: { kind: "started" },
        body: [
          {
            kind: "let",
            id: "pet",
            name: "pet",
            type: types.instance("Animal"),
            value: { kind: "new", id: "nw", name: "Dog", args: [] },
          },
          {
            kind: "expr",
            id: "call",
            expr: { kind: "method", id: "m", target: v("pv", "pet"), name: "speak", args: [] },
          },
          {
            kind: "setField",
            id: "sf",
            target: v("pv2", "pet"),
            name: "legs",
            value: num("n3", 3),
          },
        ],
      },
    ],
  };

  test("renames a class, what extends it, and its type", () => {
    expect(check(zoo).diagnostics).toEqual([]);
    const next = replaceInScripts(projectWith(zoo), {
      pattern: pattern("Animal"),
      replacement: "Pet",
    });
    const out = programOf(next);
    expect(out.classes!.map((c) => [c.name, c.extends])).toEqual([
      ["Pet", undefined],
      ["Dog", "Pet"],
    ]);
    expect(out.scripts[0]!.body[0]).toMatchObject({ type: types.instance("Pet") });
    expect(check(out).diagnostics).toEqual([]);
  });

  test("renames a member with its overrides and every use", () => {
    const next = replaceInScripts(projectWith(zoo), {
      pattern: pattern("speak"),
      replacement: "talk",
    });
    const out = programOf(next);
    expect(out.classes!.flatMap((c) => c.members.map((m) => (m as { name: string }).name))).toEqual(
      ["legs", "talk", "talk"],
    );
    expect(out.scripts[0]!.body[1]).toMatchObject({ expr: { name: "talk" } });
    const legs = replaceInScripts(projectWith(zoo), {
      pattern: pattern("legs"),
      replacement: "feet",
    });
    expect(programOf(legs).scripts[0]!.body[2]).toMatchObject({ kind: "setField", name: "feet" });
    expect(check(programOf(legs)).diagnostics).toEqual([]);
  });

  test("a name that's taken or reserved is skipped and counted", () => {
    const project = projectWith(zoo);
    const taken = replaceCounting(project, { pattern: pattern("speak"), replacement: "legs" });
    expect(taken.project).toBe(project);
    expect(taken.skipped).toBe(2);
    const reserved = replaceCounting(project, { pattern: pattern("Dog"), replacement: "class" });
    expect(reserved.project).toBe(project);
    expect(reserved.skipped).toBe(1);
  });

  const scoped: Program = {
    ...emptyProgram(),
    globals: [{ kind: "let", id: "g", name: "total", value: num("gv", 0) }],
    functions: [
      {
        id: "f",
        name: "grow",
        params: [{ name: "size", type: types.number }],
        returns: types.number,
        body: [
          { kind: "let", id: "l", name: "step", value: v("u1", "size") },
          {
            kind: "if",
            id: "i",
            condition: { kind: "boolean", id: "b", value: true },
            thenBody: [
              { kind: "let", id: "inner", name: "step", value: num("n2", 2) },
              { kind: "set", id: "s1", name: "step", value: v("u2", "step") },
            ],
            elseBody: [{ kind: "set", id: "s2", name: "step", value: v("u3", "size") }],
          },
          { kind: "return", id: "r", value: v("u4", "step") },
        ],
      },
    ],
    scripts: [
      {
        id: "e",
        event: { kind: "started" },
        body: [
          {
            kind: "forEach",
            id: "fe",
            item: "size",
            list: { kind: "list", id: "li", elementType: types.number, items: [] },
            body: [{ kind: "set", id: "s3", name: "total", value: v("u5", "size") }],
          },
        ],
      },
    ],
  };

  test("renames a local with the uses it reaches, not one that hides it", () => {
    const next = replaceInScripts(projectWith(scoped), {
      pattern: pattern("step"),
      replacement: "pace",
      ownerId: "l",
    });
    const [let1, ifStmt, ret] = programOf(next).functions[0]!.body as [Stmt, Stmt, Stmt];
    expect(let1).toMatchObject({ name: "pace" });
    expect(ifStmt).toMatchObject({
      thenBody: [{ name: "step" }, { name: "step", value: { name: "step" } }],
      elseBody: [{ name: "pace" }],
    });
    expect(ret).toMatchObject({ value: { name: "pace" } });
  });

  test("renames params and for-each items in their own scope", () => {
    const next = replaceInScripts(projectWith(scoped), {
      pattern: pattern("size"),
      replacement: "amount",
    });
    const out = programOf(next);
    expect(out.functions[0]!.params[0]!.name).toBe("amount");
    expect(out.functions[0]!.body[0]).toMatchObject({ value: { name: "amount" } });
    expect(out.scripts[0]!.body[0]).toMatchObject({
      item: "amount",
      body: [{ value: { name: "amount" } }],
    });
    const clash = replaceCounting(projectWith(scoped), {
      pattern: pattern("size"),
      replacement: "total",
    });
    expect(programOf(clash.project).functions[0]!.params[0]!.name).toBe("size");
    expect(clash.skipped).toBe(2);
  });
});

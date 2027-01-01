import { b, check, describeType, printTypeScript, types, unionOf } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import {
  renameVariable,
  saveFunction,
  saveRecord,
  saveVariable,
  followVariables,
  typeChoices,
  typeLabel,
  typeMatches,
} from "../src/project/refactor.ts";
import { crewScript } from "../src/project/sample.ts";

describe("refactoring", () => {
  test("adds a shared variable with a starting value", () => {
    const program = saveVariable(b.program({}), { name: "score", type: types.number, initial: 5 });
    expect(printTypeScript(program).code).toContain("let score: number = 5;");
  });

  test("renaming a variable keeps block notes", () => {
    const start = b.program({ globals: [b.let("best", b.num(0))] });
    const notes = { [start.globals[0]!.id]: "The best score" };
    expect(renameVariable({ ...start, notes }, "best", "top").notes).toEqual(notes);
  });

  test("marks a variable saved, and keeps it public when edited", () => {
    const start = b.program({ globals: [{ ...b.let("best", b.num(0)), public: true }] });
    const program = saveVariable(start, {
      name: "best",
      type: types.number,
      initial: 0,
      saved: true,
    });
    expect(program.globals[0]).toMatchObject({ public: true, saved: true });
    const unsaved = saveVariable(program, { name: "best", type: types.number, saved: false });
    expect(unsaved.globals[0]!.saved).toBeUndefined();
  });

  test("renames a variable everywhere except where a local hides it", () => {
    const program = b.program({
      globals: [b.let("score", b.num(0))],
      functions: [
        b.fn("local", {}, types.void, [b.let("score", b.num(1)), b.set("score", b.num(2))]),
      ],
      scripts: [b.onStart([b.set("score", b.op(b.v("score"), "+", b.num(1)))])],
    });
    const code = printTypeScript(renameVariable(program, "score", "points")).code;
    expect(code).toContain("points = points + 1;");
    expect(code).toContain("let score = 1;");
    expect(code).toContain("score = 2;");
  });

  test("changes a function's signature and fixes every call", () => {
    const program = crewScript();
    const describeFn = program.functions[1]!;
    const changed = saveFunction(
      program,
      {
        name: "summary",
        params: [{ name: "prefix", type: types.text }, describeFn.params[0]!],
        returns: types.text,
        from: [-1, 0],
      },
      describeFn.id,
    );
    const code = printTypeScript(changed).code;
    expect(code).toContain("function summary(prefix: string, goal: Goal): string {");
    expect(code).toContain("console.log(summary(/* empty */, goal));");
  });

  test("renaming one of two same-named functions leaves the other and its calls alone", () => {
    const first = b.fn("go", {}, types.void, []);
    const second = b.fn("go", {}, types.void, []);
    const program = b.program({ functions: [first, second], scripts: [] });
    const changed = saveFunction(
      program,
      { name: "went", params: [], returns: types.void, from: [] },
      second.id,
    );
    expect(changed.functions.map((f) => f.name)).toEqual(["go", "went"]);
    expect(changed.functions[0]!.id).toBe(first.id);
  });

  test("renames a record field in every new record and field access", () => {
    const program = crewScript();
    const goal = program.records[0]!;
    const changed = saveRecord(
      program,
      {
        name: "Habit",
        fields: [
          { name: "title", type: types.text },
          ...goal.fields.slice(1),
          { name: "notes", type: types.text },
        ],
        from: ["name", "streak", "doneToday", null],
      },
      "Goal",
    );
    const code = printTypeScript(changed).code;
    expect(code).toContain("type Habit = {");
    expect(code).toContain("let goals: Habit[] = [];");
    expect(code).toContain("return goal.title +");
    expect(code).toContain('goals.push({ name: "Run"'.replace("name", "title"));
    // The new field has to be filled in, so it shows up as an empty slot.
    expect(check(changed).diagnostics.map((d) => d.message)).toEqual([
      "This slot is empty. Pick a block to put in it.",
    ]);
  });

  test("offers every basic type, record type, list of them, and no type", () => {
    const choices = typeChoices(crewScript().records);
    const labels = choices.map(describeType);
    expect(labels).toEqual(
      expect.arrayContaining(["number", "Goal", "list of Goal", "Image", "list of Scene"]),
    );
    expect(choices.at(-1)).toEqual({ kind: "any" });
  });

  test("offers a union only when it's the current type", () => {
    expect(typeChoices([], types.number).some((t) => t.kind === "union")).toBe(false);
    const current = unionOf([types.number, types.text]);
    expect(typeChoices([], current).filter((t) => t.kind === "union")).toEqual([current]);
  });

  test("types go by their real names and are found by plain words", () => {
    expect(typeLabel(types.boolean)).toBe("boolean");
    for (const query of ["bool", "true", "false", "true/false"])
      expect(typeMatches(types.boolean, query)).toBe(true);
    expect(typeMatches(types.text, "string")).toBe(true);
    expect(typeMatches(types.list(types.number), "array")).toBe(true);
    expect(typeMatches(types.number, "true")).toBe(false);
  });

  test("editing a variable keeps a value that isn't typed in, and what it's marked as", () => {
    const start = saveVariable(b.program({}), { name: "list", type: types.list(types.number) });
    const [made] = start.globals;
    const items = b.list(types.number, b.num(1));
    const program = { ...start, globals: [{ ...made!, value: items, static: true, public: true }] };
    const { globals } = saveVariable(
      program,
      { name: "scores", type: types.list(types.number), keepValue: true },
      "list",
    );
    expect(globals).toEqual([{ ...program.globals[0], name: "scores" }]);
  });

  test("a variable renamed on its block renames what used it", () => {
    const start = saveVariable(
      b.program({ scripts: [b.onStart([b.set("score", b.v("score"))])] }),
      {
        name: "score",
        type: types.number,
      },
    );
    const renamed = (name: string) => ({
      ...start,
      globals: start.globals.map((g) => ({ ...g, name })),
    });
    const [stmt] = followVariables(start, renamed("points")).scripts[0]!.body;
    expect(stmt).toMatchObject({ name: "points", value: { name: "points" } });
    const unused = { ...renamed("points"), scripts: [] };
    expect(followVariables(start, unused)).toBe(unused);
  });

  test("leaves out an optional input that a call never passed", () => {
    const add = b.fn("add", { n: types.number }, types.number, [b.return(b.v("n"))]);
    const program = b.program({
      functions: [add],
      scripts: [b.onStart([b.do(b.call("add", b.num(1)))])],
    });
    const changed = saveFunction(
      program,
      {
        name: "add",
        params: [add.params[0]!, { name: "by", type: types.number, default: 1 }],
        returns: types.number,
        from: [0, -1],
      },
      add.id,
    );
    expect(printTypeScript(changed).code).toContain("add(1);");
  });
});

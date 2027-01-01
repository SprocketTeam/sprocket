import { describe, expect, test } from "vite-plus/test";
import { b, parseTypeScript, printTypeScript, types, type Program } from "../src/index.ts";
import { crewProgram } from "./crew.ts";

const print = (program: Program) => printTypeScript(program).code;

function parsed(text: string, previous?: Program): Program {
  const result = parseTypeScript(text, { previous });
  if (result.problem) throw new Error(result.problem.message);
  return result.program;
}

function problem(text: string) {
  const result = parseTypeScript(text);
  if (!result.problem) throw new Error("expected a problem");
  return { ...result.problem, text: text.slice(result.problem.from, result.problem.to) };
}

describe("parseTypeScript", () => {
  test("reads the Crew program back as the same code", () => {
    const code = print(crewProgram());
    expect(print(parsed(code))).toBe(code);
  });

  test("keeps the ids of what didn't change", () => {
    const program = crewProgram();
    const code = print(program).replace("streak: 2", "streak: 7");
    const next = parsed(code, program);
    expect(next.functions.map((f) => f.id)).toEqual(program.functions.map((f) => f.id));
    expect(next.scripts[0]!.id).toBe(program.scripts[0]!.id);
    expect(next.scripts[0]!.body.map((s) => s.id)).toEqual(
      program.scripts[0]!.body.map((s) => s.id),
    );
    expect(print(next)).toBe(code);
  });

  test("a new line gets a new id, and the lines around it keep theirs", () => {
    const say = b.do(b.call("print", b.text("hi")));
    const program = b.program({ scripts: [b.onStart([say])] });
    const code = print(program).replace(
      '  console.log("hi");',
      '  console.log("first");\n  console.log("hi");',
    );
    const body = parsed(code, program).scripts[0]!.body;
    expect(body).toHaveLength(2);
    expect(body[1]!.id).toBe(say.id);
    expect(body[0]!.id).not.toBe(say.id);
  });

  test("an edited block keeps its id when a comment says the same as its note", () => {
    const say = b.do(b.call("print", b.num(1)));
    const comment = b.comment("Greets");
    const program = {
      ...b.program({ scripts: [b.onStart([say, comment])] }),
      notes: { [say.id]: "Greets" },
    };
    const next = parsed(print(program).replace("(1)", "(2)"), program);
    expect(next.scripts[0]!.body.map((s) => s.id)).toEqual([say.id, comment.id]);
    expect(next.notes).toEqual({ [say.id]: "Greets" });
  });

  test("a line that moved keeps its ids, with a `let` or comments in it", () => {
    const say = b.do(b.call("print", b.text("hi")));
    const lines = [
      b.let("x", b.num(1), types.number),
      b.if(b.bool(true), [b.comment("one"), b.comment("two"), say]),
      b.do(b.call("print", b.text("last"))),
    ];
    const program = b.program({ scripts: [b.onStart(lines)] });
    const [first, second, last] = lines;
    const moved = { ...program, scripts: [b.onStart([last!, first!, second!])] };
    const body = parsed(print(moved), program).scripts[0]!.body;
    expect(body).toEqual([last, first, second]);
  });

  test("a block's comment stays a comment on the block", () => {
    const say = b.do(b.call("print", b.text("hi")));
    const program = {
      ...b.program({ scripts: [b.onStart([say])] }),
      notes: { [say.id]: "Greets" },
    };
    const code = print(program);
    expect(code).toContain("  // Greets\n  console.log");
    const next = parsed(code, program);
    expect(next.notes).toEqual({ [say.id]: "Greets" });
    expect(next.scripts[0]!.body).toHaveLength(1);
  });

  test("a Color stays a Color, though it prints as string", () => {
    const program = b.program({ globals: [b.let("tint", b.text("#ff0000"), types.color)] });
    expect(parsed(print(program), program).globals[0]!.type).toEqual(types.color);
  });

  test("reads shorthand for changing a variable", () => {
    const program = parsed(`let n = 0;

onStart(async () => {
  n += 2;
  n++;
});
`);
    expect(print(program)).toContain("  n = n + 2;\n  n = n + 1;");
  });

  test("names a record literal by its fields", () => {
    const program = parsed(`type Goal = {
  name: string;
  streak: number;
};

let goals: Goal[] = [];

onStart(async () => {
  goals.push({ name: "Run", streak: 0 });
});
`);
    const push = program.scripts[0]!.body[0]!;
    expect(push.kind === "expr" && push.expr.kind === "call" && push.expr.args[1]!.kind).toBe(
      "record",
    );
  });

  test("names what Sprocket doesn't support", () => {
    expect(problem("enum Mood { Happy }").message).toBe("Sprocket doesn't support `enum` yet.");
    expect(problem("let x = `hi`;").message).toMatch(/template strings/);
    expect(problem("onStart(async () => {\n  switch (1) {}\n});").text).toBe("switch");
  });

  test("points at where the code stops making sense", () => {
    const found = problem('onStart(async () => {\n  console.log("hi";\n});\n');
    expect(found.message).toBe("Expected `)` to close the inputs here, not `;`.");
    expect(found.text).toBe(";");
  });

  test("a call that waits needs `await`, as in TypeScript", () => {
    const wait = problem("onStart(async () => {\n  wait(1);\n});");
    expect(wait.text).toBe("wait(1)");
    expect(wait.message).toMatch(/`wait\(…\)` returns a Promise, add `await`/);
    const fn = problem(
      "async function rest() {\n  await wait(1);\n}\nonStart(async () => {\n  rest();\n});",
    );
    expect(fn.text).toBe("rest()");
    expect(problem('onKey("Space", () => {\n  await wait(1);\n});').message).toMatch(
      /only works inside an `async` function/,
    );
    expect(() => parsed("onStart(async () => {\n  await wait(1);\n});")).not.toThrow();
  });

  test("spans point each node back at its text", () => {
    const text = 'onStart(async () => {\n  console.log("hi");\n});';
    const result = parseTypeScript(text);
    if (result.problem) throw new Error(result.problem.message);
    const stmt = result.program.scripts[0]!.body[0]!;
    const span = result.spans.get(stmt.id)!;
    expect(text.slice(span.from, span.to)).toMatch(/^console\.log\("hi"\)/);
  });

  test("code outside an event or function is a problem", () => {
    expect(problem('console.log("hi");').message).toMatch(/inside an event/);
  });

  test("a counting loop nothing reads is a repeat, and other steps are a problem", () => {
    const program = parsed(`onStart(async () => {
  for (let i = 0; i < 3; i++) {
    console.log("hi");
  }
});
`);
    expect(program.scripts[0]!.body[0]!.kind).toBe("repeat");
    expect(
      problem(`onStart(async () => {
  for (let i = 1; i < 3; i += 2) {
  }
});`).message,
    ).toMatch(/counting loops/);
  });
});

describe("names with spaces", () => {
  const program = () =>
    b.program({
      globals: [b.let("jump height", b.num(3), types.number)],
      functions: [
        b.fn("add up", { "first number": types.number }, types.number, [
          b.return(b.op(b.v("first number"), "+", b.v("jump height"))),
        ]),
      ],
      scripts: [b.onStart([b.let("my total", b.call("add up", b.num(1)))])],
    });

  test("round trip keeps the spaced names", () => {
    const before = program();
    const next = parsed(print(before), before);
    expect(next.globals[0]!.name).toBe("jump height");
    expect(next.functions[0]!.name).toBe("add up");
    expect(next.functions[0]!.params[0]!.name).toBe("first number");
    expect(print(next)).toBe(print(before));
  });

  test("an underscore name with no spaced original stays", () => {
    const next = parsed(print(program()));
    expect(next.globals[0]!.name).toBe("jump_height");
  });
});

test("a constructor can follow a field without a semicolon", () => {
  const { problem } = parseTypeScript(
    "class Goal {\n  done: boolean = false\n  constructor() {\n    this.done = true\n  }\n}\n",
  );
  expect(problem).toBeUndefined();
});

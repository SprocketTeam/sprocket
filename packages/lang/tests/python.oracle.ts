/*
This oracle owns the Python view's promises for programs the checker accepts. It owns
`src/python/print.ts#printPython`.

```py
printPython(p).code  # → compiles as Python 3
x: float = 1         # a learner's `str`, `len`, or `math` never hides what the printed code calls
print(str(x))
```

The Python view is for reading: what has no clean Python equivalent prints as a close
approximation (src/python/print.ts), so this oracle doesn't compare results with the blocks.
Decision by GitHub 0xethen, 2026-12-18: it stays an approximation, but it must compile, and a
learner's names must not hide the builtins and modules the printed code uses. A variable named
`str` beside a "to text" block would print as `str = 1` and `print(str(str))`, which raises.

The laws:

- For every program the checker accepts, `printPython(p).code` compiles.
- For every program, `printPython` returns without throwing.
- For every program the checker accepts, every name the printed code reads is bound in it,
  imported, or a Python builtin.
- For every program the checker accepts, no name the printed code binds (a variable, a
  parameter, a loop item, a function, or a class) is a Python builtin the code reads or a name
  the code imports.

How the oracle knows: the programs are the language oracles' shared programs (tests/programs.ts),
with Python builtins and module names in the name pool. Python itself is the judge: `python3 -I`
parses the printed text with `ast`, compiles it, and lists the bound names that are also read as
builtins or imported, and the names read that are none of bound, imported, or builtin. The model
is the empty list for both.

Limits: Python 3 must be on the path. Programs hold no scenes or extensions.
*/
import { spawnSync } from "node:child_process";
import { differs, oracleProperty, pass, type Observation, type Verdict } from "@tanstack/oracles";
import { check, printPython } from "../src/index.ts";
import {
  arbitrary,
  g,
  lit,
  literals,
  names,
  none,
  plain,
  resolve,
  say,
  SHAPE_STATES,
  shapesIn,
  shapesTogether,
  type History,
  type Plan,
} from "./programs.ts";

const JUDGE = `
import ast, builtins, json, sys
src = sys.stdin.read()
try:
    tree = ast.parse(src)
    compile(tree, "main.py", "exec")
except SyntaxError as e:
    print(json.dumps({"compiles": f"{e.msg} (line {e.lineno})", "hidden": [], "undefined": []}))
    sys.exit()
bound, read, imported = set(), set(), set()
for n in ast.walk(tree):
    if isinstance(n, (ast.Import, ast.ImportFrom)):
        for a in n.names:
            imported.add((a.asname or a.name).split(".")[0])
    elif isinstance(n, ast.Name):
        (bound if isinstance(n.ctx, (ast.Store, ast.Del)) else read).add(n.id)
    elif isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
        bound.add(n.name)
    elif isinstance(n, ast.arg):
        bound.add(n.arg)
needed = {r for r in read if hasattr(builtins, r)} | imported
undefined = read - bound - imported - set(dir(builtins))
print(json.dumps({"compiles": True, "hidden": sorted(bound & needed), "undefined": sorted(undefined)}))
`;

interface Judged {
  compiles: true | string;
  hidden: string[];
  undefined: string[];
}

function judge(code: string): Judged {
  const run = spawnSync("python3", ["-I", "-c", JUDGE], { input: code, encoding: "utf8" });
  if (run.status !== 0) throw new Error(`python3 failed: ${run.stderr || run.error?.message}`);
  return JSON.parse(run.stdout) as Judged;
}

function driver(plan: Plan, observe: (checkpoint: string, value: unknown) => void) {
  try {
    steps(plan, observe);
  } catch (error) {
    observe("error", String((error as Error).message));
  }
}

function steps(plan: Plan, observe: (checkpoint: string, value: unknown) => void) {
  const checked = check(plan.program);
  observe("checker problems", checked.diagnostics.length);
  if (checked.diagnostics.length) return;
  const { code } = printPython(plan.program, checked.asyncFunctions);
  observe("code", code);
  const verdict = judge(code);
  observe("compiles", verdict.compiles);
  observe("hidden", verdict.hidden);
  observe("undefined", verdict.undefined);
}

const seen = (trace: ReadonlyArray<Observation>, checkpoint: string) =>
  trace.find((o) => o.checkpoint === checkpoint)?.value;
const accepted = (trace: ReadonlyArray<Observation>) => seen(trace, "checker problems") === 0;

const PYTHON_NAMES = new Set(["len", "str", "float", "print", "round", "math", "random", "sorted"]);

function reached(plan: Plan, trace: ReadonlyArray<Observation>): string[] {
  if (!accepted(trace)) return ["refused by the checker"];
  const states: string[] = [];
  if (names(plan.program).some((n) => PYTHON_NAMES.has(n))) states.push("a Python builtin's name");
  if (literals(plan.program).some((n) => !Number.isFinite(n) || Object.is(n, -0)))
    states.push("Infinity, NaN, or -0");
  if (names(plan.program).some((n) => n.includes(" "))) states.push("a spaced name");
  states.push(...shapesIn(plan.program));
  return states;
}

const constructed = [
  shapesTogether,
  {
    name: "a variable named str beside a to-text block",
    enters: ["a Python builtin's name"],
    build: (h: History): History => ({
      ...h,
      shapes: plain,
      fns: [],
      globals: [g(14, 0, lit(1))],
      body: [{ ...say(0), e: { ...none, k: 2, a: { ...none, k: 1 }, b: none, c: none } }],
    }),
  },
  {
    name: "Infinity and a spaced name",
    enters: ["Infinity, NaN, or -0", "a spaced name"],
    build: (h: History): History => ({
      ...h,
      shapes: plain,
      fns: [],
      globals: [g(2, 0, lit(Infinity))],
      body: [say(1)],
    }),
  },
];

const histories = {
  arbitrary,
  states: ["a Python builtin's name", "Infinity, NaN, or -0", "a spaced name", ...SHAPE_STATES],
  measured: ["refused by the checker"],
  runs: 100,
  fixedSeeds: [20261218],
  constructed,
};

const common = {
  histories,
  resolve,
  reached,
  model: () => ({ hidden: [] as string[] }),
  driver,
} as const;
const LIMITS = "As the file's opening comment says.";

const COMPILES = "the printed Python compiles";
oracleProperty({
  ...common,
  owns: ["src/python/print.ts#printPython"],
  id: COMPILES,
  law: {
    statement: "For every program the checker accepts, printPython(p).code compiles as Python 3.",
    authority:
      'src/python/print.ts: "Prints the program tree as Python". Decision by GitHub 0xethen, 2026-12-18: the Python view must compile.',
    limits: LIMITS,
  },
  check: (_plan, trace): Verdict =>
    !accepted(trace)
      ? pass
      : (differs("compiles", COMPILES, seen(trace, "compiles"), true) ?? pass),
  calibrations: [
    {
      name: "a syntax error",
      law: COMPILES,
      history: { constructed: "Infinity and a spaced name" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "compiles" ? { ...o, value: "invalid syntax (line 3)" } : o,
        ),
    },
  ],
});

const HIDDEN = "a learner's name hides nothing the code uses";
oracleProperty({
  ...common,
  owns: ["src/python/print.ts#printPython"],
  id: HIDDEN,
  law: {
    statement:
      "For every program the checker accepts, no name printPython(p).code binds is a Python builtin the code reads or a name it imports.",
    authority:
      "Decision by GitHub 0xethen, 2026-12-18: a learner's names must not hide the Python builtins and modules the printed code uses.",
    limits: LIMITS,
  },
  check: (_plan, trace, expected): Verdict =>
    !accepted(trace)
      ? pass
      : (differs("hidden", HIDDEN, seen(trace, "hidden"), expected.hidden) ?? pass),
  calibrations: [
    {
      name: "str hidden",
      law: HIDDEN,
      history: { constructed: "Infinity and a spaced name" },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === "hidden" ? { ...o, value: ["str"] } : o)),
    },
  ],
});

const DEFINED = "every name the code reads is defined";
oracleProperty({
  ...common,
  owns: ["src/python/print.ts#printPython"],
  id: DEFINED,
  law: {
    statement:
      "For every program the checker accepts, every name printPython(p).code reads is bound in the code, imported, or a Python builtin.",
    authority:
      'src/python/print.ts: "Prints the program tree as Python". Decision by GitHub 0xethen, 2026-12-18: the Python view must compile, so it names only what exists.',
    limits: LIMITS,
  },
  check: (_plan, trace, expected): Verdict =>
    !accepted(trace)
      ? pass
      : (differs("undefined", DEFINED, seen(trace, "undefined"), expected.hidden) ?? pass),
  calibrations: [
    {
      name: "a call to a renamed builtin",
      law: DEFINED,
      history: { constructed: "Infinity and a spaced name" },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === "undefined" ? { ...o, value: ["print_"] } : o)),
    },
  ],
});

const NO_THROW = "printing Python doesn't throw";
oracleProperty({
  ...common,
  owns: ["src/python/print.ts#printPython"],
  id: NO_THROW,
  law: {
    statement: "For every program, check(p) and printPython(p) return without throwing.",
    authority:
      "The studio prints the Python view on every edit; a throw leaves the view blank. Decision by GitHub 0xethen, 2026-12-18: the Python view must compile.",
    limits: LIMITS,
  },
  check: (_plan, trace): Verdict =>
    differs("error", NO_THROW, seen(trace, "error"), undefined) ?? pass,
  calibrations: [
    {
      name: "the printer threw",
      law: NO_THROW,
      history: { constructed: "Infinity and a spaced name" },
      corrupt: (trace) => [
        ...trace,
        { checkpoint: "error", value: "Cannot read properties of undefined" },
      ],
    },
  ],
});

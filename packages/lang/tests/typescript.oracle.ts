/*
This oracle owns the TypeScript view's promises for programs the checker accepts: the printed
text reads back as the same tree with the same ids, it is valid TypeScript, and it runs as the
blocks do. It owns `src/typescript/print.ts#printTypeScript`, `src/typescript/parse.ts#parseTypeScript`, and
`src/check.ts#check`, whose reserved names keep the printed text valid.

```ts
parseTypeScript(printTypeScript(p).code, { previous: p }).program // → p, every id kept
printTypeScript(p).code // → a module that parses, when check(p) finds no problem
run(printTypeScript(p).code) // → prints what the blocks print, when the blocks run without an error
parseTypeScript(withALineMoved, { previous: p }).program // → the moved line keeps its id
```

A block's number slot keeps `Infinity` and `-0`, and a saved project keeps them, so what does
`let best = Infinity` print as, and does `Infinity` read back as that number or as a variable?
And a learner can name a variable `game`: the printer imports `game` from `@sprocket/runtime`
when a block pauses the game, and two declarations of one name don't parse.

Three parts decide these laws. The names: the checker's reserved list must hold every name the
printed text brings in, or a learner's variable collides with an import or a strict-mode rule.
The literals: each number literal prints as text that reads back as that literal. The matching:
`reconcile` gives a parsed tree the ids of the tree it was printed from, by an exact match and
then by kind in order (ADR 0020), so a line moved within its block keeps its id.

The laws:

- For every program the checker accepts, `parseTypeScript(printTypeScript(p).code, { previous: p })`
  gives back `p`, ids included (ADR 0020).
- For every program the checker accepts, the printed text is a module that parses: the checker
  reserves "Names the TypeScript view relies on" (src/check.ts).
- For every program the checker accepts whose blocks run without a runtime error, running the
  printed TypeScript prints the same lines: the export is "real code the learner owns" (ADR 0004).
- For every program the checker accepts and every move of one statement within the script's
  body, reading the moved text keeps every id, and the moved statement's id follows it.
  Statements whose text is the same may trade ids.

How the oracle knows: a history is a shape for globals, functions, a record, classes, and one start script, and
`resolve` reads it as a program, picking variables of the right type from the scope, so most
programs type-check. Names come from a pool that holds spaced names, names the printer imports,
and strict-mode names; numbers from all doubles; text from awkward strings. The driver checks,
prints, parses, compiles the printed text with Node's type stripping and V8 in strict mode (the
runtime import becomes a destructuring, so a clash is still a redeclaration), runs it with a
recording `console`, and runs the blocks with the interpreter. The model is the program itself
for the round trip, and the moved id order for the move law.

Limits: no scenes, nodes, waits, or extensions, and at most one record type and one class with a
subclass; forEach walks a list literal, a `while` counts up a variable nothing else sets, and
functions don't call functions, so every run ends. A program the checker refuses
owes nothing here.
*/
import { stripTypeScriptTypes } from "node:module";
import { differs, oracleProperty, pass, type Observation, type Verdict } from "@tanstack/oracles";
import { check, parseTypeScript, printTypeScript, Runtime, type Stmt } from "../src/index.ts";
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

// Undefined fields aren't part of a tree, so they're left out before comparing.
const clean = <T>(tree: T): T =>
  Array.isArray(tree)
    ? (tree.map(clean) as T)
    : tree && typeof tree === "object"
      ? (Object.fromEntries(
          Object.entries(tree)
            .filter(([, v]) => v !== undefined)
            .map(([k, v]) => [k, clean(v)]),
        ) as T)
      : tree;

function compile(code: string) {
  const js = stripTypeScriptTypes(code, { mode: "strip" }).replace(
    /^import\s*\{([^}]*)\}\s*from\s*"@sprocket\/runtime";?$/m,
    (_all, names: string) => `const {${names}} = __runtime;`,
  );
  // oxlint-disable-next-line typescript/no-implied-eval -- V8's own parser is the independent judge here
  return new Function("__runtime", "console", `"use strict";\n${js}`) as (
    runtime: object,
    console: object,
  ) => void;
}

/** The lines of the start script's body, moved: one statement's lines cut and put before another's. */
function moved(
  code: string,
  lines: Map<string, number>,
  body: Stmt[],
  move: Plan["move"],
  notes: Record<string, string> = {},
) {
  const all = code.split("\n");
  // A statement's note prints as `//` lines above it and moves with it.
  const starts = body.map((s) => lines.get(s.id)! - 1 - (notes[s.id]?.split("\n").length ?? 0));
  const end = all.findIndex((line, i) => i > starts.at(-1)! && line === "});");
  const ranges = starts.map(
    (start, k) => [start, k + 1 < starts.length ? starts[k + 1]! : end] as const,
  );
  const from = move.from % body.length;
  const to = move.to % body.length;
  const chunks = ranges.map(([a, z]) => all.slice(a, z));
  const order = body.map((_, k) => k).filter((k) => k !== from);
  order.splice(to, 0, from);
  const text = [
    ...all.slice(0, starts[0]),
    ...order.flatMap((k) => chunks[k]!),
    ...all.slice(end),
  ].join("\n");
  return { text, order, chunks: chunks.map((c) => c.join("\n")) };
}

const ids = (tree: unknown, out: string[] = []): string[] => {
  if (Array.isArray(tree)) tree.forEach((x) => ids(x, out));
  else if (tree && typeof tree === "object")
    for (const [k, v] of Object.entries(tree)) {
      if (k === "id" && typeof v === "string") out.push(v);
      else ids(v, out);
    }
  return out;
};

// One number in one statement changed in place; a repeat's own counter is left alone.
const NUMBER = /(?<![\w."$])\d+(?:\.\d+)?(?:e[+-]?\d+)?(?![\w"])/;
function edited(chunks: string[]) {
  const editable = (line: string) => !line.trimStart().startsWith("for (let") && NUMBER.test(line);
  const at = chunks.findIndex((c) => c.split("\n").some(editable));
  if (at < 0) return undefined;
  const edit = (c: string) => {
    const lines = c.split("\n");
    const k = lines.findIndex(editable);
    lines[k] = lines[k]!.replace(NUMBER, "12345");
    return lines.join("\n");
  };
  return { at, chunks: chunks.map((c, i) => (i === at ? edit(c) : c)) };
}

async function driver(plan: Plan, observe: (checkpoint: string, value: unknown) => void) {
  try {
    await steps(plan, observe);
  } catch (error) {
    observe("error", String((error as Error).message));
  }
}

async function steps(plan: Plan, observe: (checkpoint: string, value: unknown) => void) {
  const { program } = plan;
  const checked = check(program);
  observe("checker problems", checked.diagnostics.length);
  if (checked.diagnostics.length) return;
  const printed = printTypeScript(program, checked.asyncFunctions);
  observe("code", printed.code);
  let made = 0;
  const newId = () => `new${++made}`;
  const read = parseTypeScript(printed.code, { previous: program, newId });
  observe("read back", read.problem ? { problem: read.problem.message } : clean(read.program));

  let run: ReturnType<typeof compile> | undefined;
  try {
    run = compile(printed.code);
    observe("parses", true);
  } catch (error) {
    observe("parses", String((error as Error).message));
  }

  const blocks: string[] = [];
  const runtime = new Runtime(program, { print: (t) => blocks.push(t) });
  runtime.start();
  runtime.tick(1 / 60);
  const ran = runtime.errors.length === 0 && runtime.state === "finished";
  observe("blocks", { ran, output: blocks });
  if (ran && run) {
    const output: string[] = [];
    const starts: (() => Promise<void>)[] = [];
    try {
      const runtime = {
        onStart: (fn: () => Promise<void>) => starts.push(fn),
        game: {},
        isKeyDown: () => false,
      };
      run(runtime, { log: (t: unknown) => output.push(String(t)) });
      for (const start of starts) await start();
      observe("typescript", { output });
    } catch (error) {
      observe("typescript", { output, error: String((error as Error).message) });
    }
  }

  const body = program.scripts[0]!.body;
  if (body.length >= 2 && !read.problem) {
    const edit = moved(printed.code, printed.lines, body, plan.move, program.notes);
    observe("moved", { order: edit.order, chunks: edit.chunks });
    const after = parseTypeScript(edit.text, { previous: program, newId });
    observe(
      "moved read back",
      after.problem
        ? { problem: after.problem.message }
        : { body: after.program.scripts[0]!.body.map((s) => s.id), ids: ids(after.program).sort() },
    );
  }

  if (body.length && !read.problem) {
    const all = moved(printed.code, printed.lines, body, { from: 0, to: 0 }, program.notes);
    const change = edited(all.chunks);
    if (change) {
      const noteLines = program.notes?.[body[0]!.id]?.split("\n").length ?? 0;
      const head = printed.code
        .split("\n")
        .slice(0, printed.lines.get(body[0]!.id)! - 1 - noteLines);
      const tail = printed.code
        .split("\n")
        .slice(head.length + all.chunks.join("\n").split("\n").length);
      const text = [...head, ...change.chunks, ...tail].join("\n");
      observe("edited", {
        at: change.at,
        kept: [...new Set(ids(body.filter((_, i) => i !== change.at)))].sort(),
      });
      const after = parseTypeScript(text, { previous: program, newId });
      observe(
        "edited read back",
        after.problem
          ? { problem: after.problem.message }
          : { body: after.program.scripts[0]!.body.map((s) => s.id), ids: ids(after.program) },
      );
    }
  }
}

const seen = (trace: ReadonlyArray<Observation>, checkpoint: string) =>
  trace.find((o) => o.checkpoint === checkpoint)?.value;

// The round trip owes the program itself; the move owes the old ids in the moved order.
const model = (plan: Plan, trace: ReadonlyArray<Observation>) => {
  const body = plan.program.scripts[0]!.body.map((s) => s.id);
  const move = seen(trace, "moved") as { order: number[] } | undefined;
  return {
    program: clean(plan.program),
    ids: ids(plan.program).sort(),
    body: move ? move.order.map((k) => body[k]!) : body,
    original: body,
  };
};

const accepted = (trace: ReadonlyArray<Observation>) => seen(trace, "checker problems") === 0;

// Every number literal set to 0, as a read that drops Infinity and -0 would give.
const zeroed = (tree: unknown): unknown =>
  Array.isArray(tree)
    ? tree.map(zeroed)
    : tree && typeof tree === "object"
      ? Object.fromEntries(
          Object.entries(tree).map(([k, v]) => [
            k,
            k === "value" && typeof v === "number" ? 0 : zeroed(v),
          ]),
        )
      : tree;

const RESERVED_LIKE = new Set([
  "game",
  "isKeyDown",
  "subscenes",
  "eval",
  "arguments",
  "on",
  "Infinity",
  "NaN",
]);
function reached(plan: Plan, trace: ReadonlyArray<Observation>): string[] {
  const states: string[] = [];
  if (!accepted(trace))
    return names(plan.program).some((n) => RESERVED_LIKE.has(n))
      ? ["a name the printer imports, refused"]
      : ["refused by the checker"];
  if (literals(plan.program).some((n) => !Number.isFinite(n) || Object.is(n, -0)))
    states.push("Infinity, NaN, or -0");
  if (names(plan.program).some((n) => n.includes(" "))) states.push("a spaced name");
  if (seen(trace, "typescript")) states.push("both ran");
  const move = seen(trace, "moved") as { order: number[] } | undefined;
  if (move && move.order.some((k, i) => k !== i)) states.push("a line moved");
  if (seen(trace, "edited")) states.push("a number edited");
  states.push(...shapesIn(plan.program));
  return states;
}

const constructed = [
  shapesTogether,
  {
    name: "a number edited in the second line",
    enters: ["a number edited", "both ran"],
    build: (h: History): History => ({
      ...h,
      shapes: plain,
      fns: [],
      globals: [],
      body: [say(1), { ...say(0), e: { ...none, k: 2, a: lit(2.5), b: none, c: none } }],
    }),
  },
  {
    name: "best = Infinity, and -0",
    enters: ["Infinity, NaN, or -0", "both ran"],
    build: (h: History): History => ({
      ...h,
      shapes: plain,
      fns: [],
      globals: [g(1, 0, lit(Infinity)), g(0, 0, lit(-0))],
      body: [
        {
          k: 1,
          i: 0,
          e: { ...none, k: 2, a: { ...none, k: 1, i: 0 }, b: none, c: none },
          body: [],
          other: [],
        },
      ],
    }),
  },
  {
    name: "a variable named game, beside a print",
    enters: ["a name the printer imports, refused"],
    build: (h: History): History => ({
      ...h,
      shapes: plain,
      fns: [],
      globals: [g(5, 0, lit(1))],
      body: [{ k: 9, i: 1, e: none, body: [], other: [] }],
    }),
  },
  {
    name: "a spaced name",
    enters: ["a spaced name", "both ran"],
    build: (h: History): History => ({
      ...h,
      shapes: plain,
      fns: [],
      globals: [g(2, 0, lit(3))],
      body: [say(1)],
    }),
  },
  {
    name: "the first line moved to the end",
    enters: ["a line moved", "both ran"],
    build: (h: History): History => ({
      ...h,
      shapes: plain,
      fns: [],
      globals: [],
      body: [say(1), say(2), say(5)],
      move: { from: 0, to: 2 },
    }),
  },
];

const histories = {
  arbitrary,
  states: [
    "Infinity, NaN, or -0",
    "a name the printer imports, refused",
    "a spaced name",
    "both ran",
    "a line moved",
    "a number edited",
    ...SHAPE_STATES,
  ],
  measured: ["refused by the checker"],
  runs: 100,
  fixedSeeds: [20261218],
  constructed,
};

const law = (
  id: string,
  statement: string,
  authority: string,
  limits = "As the file's opening comment says.",
) => ({
  id,
  law: { statement, authority, limits },
});

const common = {
  histories,
  resolve,
  reached,
  model,
  driver,
} as const;

const ROUND_TRIP = "the text reads back as the same tree";
oracleProperty({
  ...common,
  owns: [
    "src/typescript/print.ts#printTypeScript",
    "src/typescript/parse.ts#parseTypeScript",
    "src/check.ts#check",
  ],
  ...law(
    ROUND_TRIP,
    "For every program the checker accepts, parseTypeScript(printTypeScript(p).code, { previous: p }) gives back p, ids and every number literal (Infinity, NaN, and -0 included) the same.",
    "ADR 0020: typed text becomes a tree again without losing what the tree holds; its round-trip test expects the same tree with the same ids. Decision by GitHub 0xethen, 2026-12-18: number literals JSON can't hold are kept.",
  ),
  check: (_plan, trace, expected): Verdict =>
    !accepted(trace)
      ? pass
      : (differs("read back", ROUND_TRIP, seen(trace, "read back"), expected.program) ?? pass),
  calibrations: [
    {
      name: "a literal read back as 0",
      law: ROUND_TRIP,
      history: { constructed: "best = Infinity, and -0" },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === "read back" ? { ...o, value: zeroed(o.value) } : o)),
    },
  ],
});

const VALID = "the printed text is valid TypeScript";
oracleProperty({
  ...common,
  owns: [
    "src/typescript/print.ts#printTypeScript",
    "src/typescript/parse.ts#parseTypeScript",
    "src/check.ts#check",
  ],
  ...law(
    VALID,
    "For every program the checker accepts, printTypeScript(p).code is a module that parses: no name is declared twice and no strict-mode rule is broken.",
    'src/check.ts, the reserved list\'s comment: "Names the TypeScript view relies on". Decision by GitHub 0xethen, 2026-12-18: reserve every name the printed text brings in.',
  ),
  check: (_plan, trace): Verdict =>
    !accepted(trace) ? pass : (differs("parses", VALID, seen(trace, "parses"), true) ?? pass),
  calibrations: [
    {
      name: "a redeclared import",
      law: VALID,
      history: { constructed: "a spaced name" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "parses"
            ? { ...o, value: "Identifier 'game' has already been declared" }
            : o,
        ),
    },
  ],
});

const RUNS = "the printed text runs as the blocks do";
oracleProperty({
  ...common,
  owns: [
    "src/typescript/print.ts#printTypeScript",
    "src/typescript/parse.ts#parseTypeScript",
    "src/check.ts#check",
  ],
  ...law(
    RUNS,
    "For every program the checker accepts whose blocks run without a runtime error, running printTypeScript(p).code prints the same lines in the same order, and doesn't throw.",
    "ADR 0004: the course ends with real code the learner owns, exported from the same program.",
  ),
  check: (_plan, trace): Verdict => {
    const blocks = seen(trace, "blocks") as { ran: boolean; output: string[] } | undefined;
    if (!accepted(trace) || !blocks?.ran || seen(trace, "parses") !== true) return pass;
    return (
      differs("typescript", RUNS, seen(trace, "typescript"), { output: blocks.output }) ?? pass
    );
  },
  calibrations: [
    {
      name: "a line printed twice",
      law: RUNS,
      history: { constructed: "a spaced name" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "typescript"
            ? { ...o, value: { output: [...(o.value as { output: string[] }).output, "hi"] } }
            : o,
        ),
    },
  ],
});

const MOVE = "a moved line keeps its id";
oracleProperty({
  ...common,
  owns: [
    "src/typescript/print.ts#printTypeScript",
    "src/typescript/parse.ts#parseTypeScript",
    "src/check.ts#check",
  ],
  ...law(
    MOVE,
    "For every program the checker accepts and every move of one statement within the start script's body, parseTypeScript of the moved text with { previous: p } keeps every id of p, and each statement's id moves with it; statements whose text is the same may trade ids.",
    "ADR 0020: ids are kept by matching, statements by an exact match and then by kind in order. Decision by GitHub 0xethen, 2026-12-18: an exact match finds a moved, unchanged line anywhere in its block.",
    "Moves happen only in the start script's top level, and not where comments sit next to each other before or after the move, since they print as one run of `//` lines. A program whose own round trip fails owes nothing here: the first law reports it.",
  ),
  check: (_plan, trace, expected): Verdict => {
    const after = seen(trace, "moved read back") as
      | { body: string[]; ids: string[] }
      | { problem: string }
      | undefined;
    const move = seen(trace, "moved") as { order: number[]; chunks: string[] } | undefined;
    if (!accepted(trace) || !after || !move) return pass;
    if (differs("read back", MOVE, seen(trace, "read back"), expected.program)) return pass;
    if ("problem" in after)
      return differs("moved read back", MOVE, after.problem, "no problem") ?? pass;
    // Two statements with the same text may hold each other's ids.
    const textOf = new Map(expected.body.map((id, i) => [id, move.chunks[move.order[i]!]!.trim()]));
    // Comments one after another print as one run of `//` lines: moving inside it edits a comment.
    const comment = move.chunks.map((c) => c.trimStart().startsWith("//"));
    const moved = move.order.map((k) => comment[k]!);
    const run = (list: boolean[]) => list.some((c, i) => c && list[i + 1]);
    if (run(comment) || run(moved)) return pass;
    const same = after.body.every(
      (id, i) => id === expected.body[i] || textOf.get(id) === textOf.get(expected.body[i]!),
    );
    return (
      differs("moved read back", MOVE, after.ids, expected.ids, "an id was lost or made new") ??
      (same
        ? undefined
        : differs(
            "moved read back",
            MOVE,
            after.body,
            expected.body,
            "a statement's id didn't follow it",
          )) ??
      pass
    );
  },
  calibrations: [
    {
      name: "the moved line got a new id",
      law: MOVE,
      history: { constructed: "the first line moved to the end" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "moved read back" && "ids" in (o.value as object)
            ? {
                ...o,
                value: {
                  ...(o.value as object),
                  ids: [...(o.value as { ids: string[] }).ids.slice(1), "new1"],
                },
              }
            : o,
        ),
    },
  ],
});

const NO_THROW = "checking, printing, and reading don't throw";
oracleProperty({
  ...common,
  owns: [
    "src/typescript/print.ts#printTypeScript",
    "src/typescript/parse.ts#parseTypeScript",
    "src/check.ts#check",
  ],
  ...law(
    NO_THROW,
    "For every program, check(p), printTypeScript(p), and parseTypeScript of the printed, moved, or edited text return without throwing.",
    "src/typescript/parse.ts: parseTypeScript reports a problem instead of throwing, and the studio prints and checks on every edit.",
  ),
  check: (_plan, trace): Verdict =>
    differs("error", NO_THROW, seen(trace, "error"), undefined) ?? pass,
  calibrations: [
    {
      name: "the printer threw",
      law: NO_THROW,
      history: { constructed: "a spaced name" },
      corrupt: (trace) => [
        ...trace,
        { checkpoint: "error", value: "Cannot read properties of undefined" },
      ],
    },
  ],
});

const EDIT = "an edited line keeps its id";
oracleProperty({
  ...common,
  owns: [
    "src/typescript/print.ts#printTypeScript",
    "src/typescript/parse.ts#parseTypeScript",
    "src/check.ts#check",
  ],
  ...law(
    EDIT,
    "For every program the checker accepts, changing one number in one statement of the start script's body and reading the text with { previous: p } keeps the body's statement ids in order, and every id inside the other statements.",
    "ADR 0020: statements that aren't an exact match are matched by kind in order, so an edited statement keeps its id.",
    "Edits change the first number of the first statement that has one, and never a repeat's counter at any depth. A program whose own round trip fails owes nothing here: the first law reports it.",
  ),
  check: (_plan, trace, expected): Verdict => {
    const after = seen(trace, "edited read back") as
      | { body: string[]; ids: string[] }
      | { problem: string }
      | undefined;
    const edit = seen(trace, "edited") as { kept: string[] } | undefined;
    if (!accepted(trace) || !after || !edit) return pass;
    if (differs("read back", EDIT, seen(trace, "read back"), expected.program)) return pass;
    if ("problem" in after)
      return differs("edited read back", EDIT, after.problem, "no problem") ?? pass;
    const body = expected.original;
    const lost = edit.kept.filter((id) => !after.ids.includes(id));
    return (
      differs("edited read back", EDIT, after.body, body, "a statement's id changed") ??
      differs("edited read back", EDIT, lost, [], "an id in an unedited statement was lost") ??
      pass
    );
  },
  calibrations: [
    {
      name: "the edited line got a new id",
      law: EDIT,
      history: { constructed: "a number edited in the second line" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "edited read back" && "body" in (o.value as object)
            ? {
                ...o,
                value: {
                  ...(o.value as object),
                  body: ["new99", ...(o.value as { body: string[] }).body.slice(1)],
                },
              }
            : o,
        ),
    },
  ],
});

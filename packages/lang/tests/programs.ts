// Programs for the language's oracles: shapes that fast-check makes and shrinks, read as typed programs.
import fc from "fast-check";
import { b, types, type Expr, type Program, type Stmt, type Type } from "../src/index.ts";

export const NAMES = [
  "x",
  "score",
  "jump height",
  "jump_height",
  "best time",
  "game",
  "isKeyDown",
  "subscenes",
  "eval",
  "arguments",
  "on",
  "Infinity",
  "NaN",
  "len",
  "str",
  "float",
  "print",
  "round",
  "math",
  "random",
  "sorted",
  "class",
  "item",
];
// Most names in NAMES are refused, so most picks come from these instead.
const USABLE = ["lives", "speed", "total", "top speed", "level", "len", "str", "sorted", "a", "b2"];
const TEXTS = [
  "",
  "hi",
  'say "hi"',
  "back\\slash",
  "line\nbreak",
  "${x}",
  "`tick`",
  "😀",
  "\ud83d",
  "*/",
  "// x",
];
export const SPECIAL = [0, -0, 1, 2.5, -3, 1e21, Infinity, -Infinity, NaN];

export interface ExprShape {
  k: number;
  n: number;
  t: number;
  i: number;
  a: ExprShape | null;
  b: ExprShape | null;
  c: ExprShape | null;
}
export interface StmtShape {
  k: number;
  i: number;
  e: ExprShape;
  body: StmtShape[];
  other: StmtShape[];
}
export interface History {
  globals: { name: number; type: number; e: ExprShape }[];
  fns: { name: number; params: number[]; e: ExprShape }[];
  /** A record and a class the program can use; at 0 there's none. */
  shapes: { record: number; class: number; field: number; other: number; e: ExprShape };
  body: StmtShape[];
  move: { from: number; to: number };
  // A comment on a block: 1 + which body statement gets it, and its text; at 0 means none.
  note: { at: number; t: number };
}

const number = fc.oneof(fc.constantFrom(...SPECIAL), fc.double());
const small = fc.nat({ max: 30 });
const named = fc.nat({ max: 200 });
const leaf: fc.Arbitrary<ExprShape> = fc.record({
  k: small,
  n: number,
  t: small,
  i: small,
  a: fc.constant(null),
  b: fc.constant(null),
  c: fc.constant(null),
});
// Depth by levels rather than fc.letrec, which can't take a built history back.
const deeper = (inner: fc.Arbitrary<ExprShape>): fc.Arbitrary<ExprShape> =>
  fc.oneof(
    leaf,
    fc.record({ k: small, n: number, t: small, i: small, a: inner, b: inner, c: inner }),
  );
const expr = deeper(deeper(deeper(leaf)));
const statement = (inner: fc.Arbitrary<StmtShape> | null): fc.Arbitrary<StmtShape> =>
  fc.record({
    k: small,
    i: named,
    e: expr,
    body: inner
      ? fc.array(inner, { maxLength: 2 })
      : fc.array(fc.constant(null as never), { maxLength: 0 }),
    other: inner
      ? fc.array(inner, { maxLength: 1 })
      : fc.array(fc.constant(null as never), { maxLength: 0 }),
  });
const stmt = statement(statement(statement(null)));

export const arbitrary: fc.Arbitrary<History> = fc.record({
  globals: fc.array(fc.record({ name: named, type: small, e: expr }), { maxLength: 3 }),
  fns: fc.array(fc.record({ name: named, params: fc.array(named, { maxLength: 2 }), e: expr }), {
    maxLength: 2,
  }),
  shapes: fc.record({ record: small, class: small, field: named, other: named, e: expr }),
  body: fc.array(stmt, { maxLength: 5 }),
  move: fc.record({ from: small, to: small }),
  note: fc.record({ at: small, t: small }),
});

const GLOBAL_TYPES: Type[] = [types.number, types.text, types.boolean, types.list(types.number)];
const ARITH = ["+", "-", "*", "/", "%"] as const;
const COMPARE = ["<", ">", "<=", ">=", "==", "!="] as const;

interface Scope {
  vars: { name: string; type: Type }[];
  fns: { name: string; arity: number }[];
  /** The fields of the record and the class: a number, and a text for the record. */
  fields: { number: string; text: string };
  /** The class objects are made from: the subclass when there is one. */
  made: string;
}
const ofType = (scope: Scope, kind: Type["kind"]) => scope.vars.filter((v) => v.type.kind === kind);
const name = (i: number) => NAMES[i] ?? USABLE[i % USABLE.length]!;
const text = (i: number) => TEXTS[i % TEXTS.length]!;
export const none: ExprShape = { k: 0, n: 0, t: 0, i: 0, a: null, b: null, c: null };

function num(s: ExprShape | null, scope: Scope): Expr {
  const e = s ?? none;
  const vars = ofType(scope, "number");
  switch (e.k % 10) {
    case 1:
      return vars.length ? b.v(vars[e.i % vars.length]!.name) : b.num(e.n);
    case 2:
      return b.op(num(e.a, scope), ARITH[e.i % ARITH.length]!, num(e.b, scope));
    case 3:
      return b.neg(num(e.a, scope));
    case 4:
      return b.conditional(bool(e.a, scope), num(e.b, scope), num(e.c, scope));
    case 5:
      return b.call(e.i % 2 ? "round" : "floor", num(e.a, scope));
    case 6:
      return b.call("length", txt(e.a, scope));
    case 7: {
      const fn = scope.fns[e.i % Math.max(1, scope.fns.length)];
      if (!fn) return b.num(e.n);
      const args = [e.a, e.b].slice(0, fn.arity).map((a) => num(a, scope));
      return b.call(fn.name, ...args);
    }
    case 8: {
      const records = ofType(scope, "record");
      return records.length
        ? b.field(b.v(records[e.i % records.length]!.name), scope.fields.number)
        : b.num(e.n);
    }
    case 9: {
      const objects = ofType(scope, "instance");
      if (!objects.length) return b.num(e.n);
      return e.i % 3
        ? b.callMethod(b.v(objects[e.i % objects.length]!.name), "value", num(e.a, scope))
        : b.static("Tally", "made");
    }
    default:
      return b.num(e.n);
  }
}

function bool(s: ExprShape | null, scope: Scope): Expr {
  const e = s ?? none;
  const vars = ofType(scope, "boolean");
  const lists = ofType(scope, "list");
  switch (e.k % 6) {
    case 1:
      return vars.length ? b.v(vars[e.i % vars.length]!.name) : b.bool(e.i % 2 === 0);
    case 2:
      return b.op(num(e.a, scope), COMPARE[e.i % COMPARE.length]!, num(e.b, scope));
    case 3:
      return b.op(bool(e.a, scope), e.i % 2 ? "and" : "or", bool(e.b, scope));
    case 4:
      return b.not(bool(e.a, scope));
    case 5:
      return lists.length
        ? b.call("contains", b.v(lists[e.i % lists.length]!.name), num(e.a, scope))
        : b.bool(e.i % 2 === 1);
    default:
      return b.bool(e.i % 2 === 0);
  }
}

function txt(s: ExprShape | null, scope: Scope): Expr {
  const e = s ?? none;
  const vars = ofType(scope, "text");
  switch (e.k % 4) {
    case 1:
      return vars.length ? b.v(vars[e.i % vars.length]!.name) : b.text(text(e.t));
    case 2:
      return b.call("toText", num(e.a, scope));
    case 3:
      return b.call("toText", bool(e.a, scope));
    default:
      return b.text(text(e.t));
  }
}

const valueOf = (type: Type, e: ExprShape, scope: Scope): Expr =>
  type.kind === "number"
    ? num(e, scope)
    : type.kind === "text"
      ? txt(e, scope)
      : type.kind === "boolean"
        ? bool(e, scope)
        : type.kind === "record"
          ? b.rec(type.name, {
              [scope.fields.number]: num(e.a, scope),
              [scope.fields.text]: txt(e.b, scope),
            })
          : type.kind === "instance"
            ? b.new(scope.made, num(e.a, scope))
            : b.list(types.number, num(e.a, scope), num(e.b, scope));

function stmts(shapes: StmtShape[], scope: Scope): Stmt[] {
  const inner: Scope = { ...scope, vars: [...scope.vars] };
  return shapes.map((s) => {
    switch (s.k % 14) {
      case 0: {
        const v = inner.vars[s.i % Math.max(1, inner.vars.length)];
        return v
          ? b.set(v.name, valueOf(v.type, s.e, inner))
          : b.do(b.call("print", txt(s.e, inner)));
      }
      case 2:
        return b.if(bool(s.e, inner), stmts(s.body, inner), stmts(s.other, inner));
      case 3: {
        if (s.i % 2) return b.repeat(b.num(s.i % 4), stmts(s.body, inner));
        const item = name(s.i);
        const body = stmts(s.body, {
          ...inner,
          vars: [...inner.vars, { name: item, type: types.number }],
        });
        const [from, to] = s.i % 4 ? [3, 1] : [1, 3];
        return b.count(item, b.num(from!), s.i % 4 ? "down" : "to", b.num(to!), body);
      }
      case 4: {
        const item = name(s.i);
        const body = stmts(s.body, {
          ...inner,
          vars: [...inner.vars, { name: item, type: types.number }],
        });
        return b.forEach(item, b.list(types.number, num(s.e.a, inner), num(s.e.b, inner)), body);
      }
      case 5: {
        const lists = ofType(inner, "list");
        return lists.length
          ? b.do(b.call("push", b.v(lists[s.i % lists.length]!.name), num(s.e, inner)))
          : b.do(b.call("print", txt(s.e, inner)));
      }
      case 6: {
        const local = b.let(name(s.i), num(s.e, inner));
        inner.vars.push({ name: name(s.i), type: types.number });
        return local;
      }
      case 7:
        return b.comment(text(s.e.t));
      case 8:
        return b.do(num({ ...s.e, k: 7 }, inner));
      // Blocks whose TypeScript imports `game` and `isKeyDown` from the runtime.
      case 9:
        return s.i % 2
          ? b.do(b.call("pauseGame"))
          : b.if(b.call("keyDown", b.text("Space")), stmts(s.body, inner));
      // One counter for them all, which nothing else sets, so each loop ends.
      case 10:
        return b.while(b.op(b.v(SPINS), "<", b.num(s.i % 5)), [
          ...stmts(s.body, inner),
          b.set(SPINS, b.op(b.v(SPINS), "+", b.num(1))),
        ]);
      case 11: {
        const records = ofType(inner, "record");
        if (!records.length) return b.do(b.call("print", txt(s.e, inner)));
        const record = b.v(records[s.i % records.length]!.name);
        return s.i % 2
          ? b.setField(record, inner.fields.number, num(s.e, inner))
          : b.setField(record, inner.fields.text, txt(s.e, inner));
      }
      case 12: {
        const objects = ofType(inner, "instance");
        return objects.length
          ? b.do(b.callMethod(b.v(objects[s.i % objects.length]!.name), "add", num(s.e, inner)))
          : b.do(b.call("print", txt(s.e, inner)));
      }
      case 13: {
        const shaped = inner.vars.find((v) => v.type.kind === (s.i % 2 ? "record" : "instance"));
        const type = shaped?.type ?? types.number;
        const local = b.let(name(s.i), valueOf(type, s.e, inner), type);
        inner.vars.push({ name: name(s.i), type });
        return local;
      }
      default:
        return b.do(b.call("print", txt(s.e, inner)));
    }
  });
}

const SPINS = "spins";

const RECORD = types.record("Spot");
const OBJECT = types.instance("Tally");

/** A class with every kind of member, or one more that extends it and runs its methods with `super`. */
function classesOf({ class: kind, field, e }: History["shapes"]) {
  if (!(kind % 4)) return [];
  const count = name(field);
  const own: Scope = {
    vars: [{ name: "by", type: types.number }],
    fns: [],
    fields: { number: "", text: "" },
    made: "",
  };
  const mine = () => b.field(b.this(), count);
  const isAbstract = kind % 4 === 3;
  const tally = b.class("Tally", [
    b.classField("made", types.number, b.num(0), { static: true }),
    { ...b.classField("first", types.number), readonly: true },
    b.classField(count, types.number, b.num(0), { access: "protected" }),
    b.ctor({ start: types.number }, [
      b.setField(b.this(), "first", b.v("start")),
      b.setField(b.this(), count, b.v("start")),
      b.setStatic("Tally", "made", b.op(b.static("Tally", "made"), "+", b.num(1))),
    ]),
    b.method("add", { by: types.number }, types.void, [
      b.setField(b.this(), count, b.op(mine(), "+", b.v("by"))),
    ]),
    isAbstract
      ? { ...b.method("value", { by: types.number }, types.number, []), abstract: true }
      : b.method("value", { by: types.number }, types.number, [
          b.return(b.op(mine(), "-", num(e, own))),
        ]),
  ]);
  if (kind % 4 === 1) return [tally];
  const more = b.class(
    "Double",
    [
      b.method("add", { by: types.number }, types.void, [
        b.do(b.callMethod(b.parent(), "add", b.v("by"))),
        b.do(b.callMethod(b.parent(), "add", num(e, own))),
      ]),
      b.method("value", { by: types.number }, types.number, [
        b.return(
          isAbstract ? b.field(b.this(), "first") : b.callMethod(b.parent(), "value", b.v("by")),
        ),
      ]),
    ],
    "Tally",
  );
  return [isAbstract ? { ...tally, abstract: true as const } : tally, more];
}

// `b` numbers ids from a counter shared by every history, so ids are renamed in tree order.
function renumber<T>(tree: T): T {
  let next = 0;
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (!node || typeof node !== "object") return node;
    return Object.fromEntries(
      Object.entries(node).map(([k, v]) => [
        k,
        k === "id" && typeof v === "string" ? `i${++next}` : walk(v),
      ]),
    );
  };
  return walk(tree) as T;
}

export interface Plan {
  program: Program;
  move: { from: number; to: number };
}

export function resolve(history: History): Plan {
  const { shapes } = history;
  const classes = classesOf(shapes);
  const fields = { number: name(shapes.field), text: name(shapes.other) };
  const records =
    shapes.record % 2
      ? [b.record("Spot", { [fields.number]: types.number, [fields.text]: types.text })]
      : [];
  const scope: Scope = { vars: [], fns: [], fields, made: classes.at(-1)?.name ?? "" };
  const kinds = [
    ...GLOBAL_TYPES,
    ...(records.length ? [RECORD] : []),
    ...(classes.length ? [OBJECT] : []),
  ];
  const globals = history.globals.map((g) => {
    const type = kinds[g.type % kinds.length]!;
    const decl = b.let(name(g.name), valueOf(type, g.e, scope), type);
    scope.vars.push({ name: name(g.name), type });
    return decl;
  });
  const functions = history.fns.map((f) => {
    const params = Object.fromEntries(f.params.map((p) => [name(p), types.number]));
    const own: Scope = {
      ...scope,
      vars: [...scope.vars, ...Object.keys(params).map((n) => ({ name: n, type: types.number }))],
      fns: [],
    };
    return b.fn(name(f.name), params, types.number, [b.return(num(f.e, own))]);
  });
  scope.fns = functions.map((f) => ({ name: f.name, arity: f.params.length }));
  const body = stmts(history.body, scope);
  const program = b.program({
    records,
    ...(classes.length && { classes }),
    globals: names(body).includes(SPINS) ? [...globals, b.let(SPINS, b.num(0))] : globals,
    functions,
    scripts: [b.onStart(body)],
  });
  const numbered = renumber(program);
  const start = numbered.scripts[0]!.body;
  const { at, t } = history.note;
  // A comment block's note would print as `//` lines that join its own.
  const noted = start.filter((s) => s.kind !== "comment");
  if (at && noted.length)
    numbered.notes = { [noted[(at - 1) % noted.length]!.id]: text(t) || "note" };
  return { program: numbered, move: history.move };
}

export const literals = (tree: unknown): number[] =>
  Array.isArray(tree)
    ? tree.flatMap(literals)
    : tree && typeof tree === "object"
      ? (tree as { kind?: string }).kind === "number"
        ? [(tree as { value: number }).value]
        : Object.values(tree).flatMap(literals)
      : [];
export const names = (tree: unknown): string[] =>
  Array.isArray(tree)
    ? tree.flatMap(names)
    : tree && typeof tree === "object"
      ? Object.entries(tree).flatMap(([k, v]) =>
          ["name", "item"].includes(k) && typeof v === "string" ? [v] : names(v),
        )
      : [];

export const g = (nameAt: number, type: number, e: ExprShape) => ({ name: nameAt, type, e });
export const lit = (n: number): ExprShape => ({ ...none, n });
export const say = (t: number): StmtShape => ({
  k: 1,
  i: 0,
  e: { ...none, k: 0, t },
  body: [],
  other: [],
});

/** Whether any part of the program is of this kind. */
export const holds = (tree: unknown, kind: string): boolean =>
  Array.isArray(tree)
    ? tree.some((x) => holds(x, kind))
    : !!tree &&
      typeof tree === "object" &&
      ((tree as { kind?: string }).kind === kind ||
        Object.values(tree).some((x) => holds(x, kind)));
/** Which of the bigger shapes a program has. */
export const shapesIn = (program: Program): string[] => [
  ...(holds(program.scripts, "while") ? ["a while loop"] : []),
  ...(holds([program.globals, program.scripts], "record") ? ["a record"] : []),
  ...(holds([program.globals, program.scripts], "new") ? ["an object"] : []),
  ...(holds(program.classes, "parent") ? ["super"] : []),
];
export const SHAPE_STATES = ["a while loop", "a record", "an object", "super"];
export const shapesTogether = {
  name: "a record, an abstract class, and a while loop",
  enters: SHAPE_STATES,
  build: (h: History): History => ({
    ...h,
    fns: [],
    shapes: { record: 1, class: 3, field: 1, other: 22, e: lit(2) },
    globals: [
      g(0, 4, { ...none, a: lit(1), b: none, c: none }),
      g(22, 5, { ...none, a: lit(3), b: none, c: none }),
    ],
    body: [
      { k: 10, i: 3, e: none, body: [{ ...say(1), k: 12, e: lit(4) }], other: [] },
      { k: 11, i: 1, e: { ...none, k: 9, i: 1 }, body: [], other: [] },
      { ...say(0), e: { ...none, k: 2, a: { ...none, k: 8 }, b: none, c: none } },
    ],
  }),
};
export const plain: History["shapes"] = { record: 0, class: 0, field: 0, other: 0, e: none };

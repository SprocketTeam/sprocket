import {
  SELF,
  assignable,
  sameType,
  withClasses,
  type Expr,
  type Program,
  type Script,
  type Stmt,
  type Type,
} from "./ast.ts";
import { fromCopies } from "./copies.ts";
import { impliedType } from "./printing.ts";

type Node = Record<string, unknown>;

/** Old ids by new, and the name of the script's own node, which prints as `this` like `self`. */
type Ids = Map<string, string> & { selfName?: string; notes?: Record<string, string> };

// Lists whose item type was guessed from their items, since nothing in the text said it.
const guessed = new WeakSet<object>();

export function markGuessed(list: Expr) {
  guessed.add(list);
}

/** A copy of a guessed list is guessed too. */
export function keepGuessed(from: object, to: object) {
  if (guessed.has(from)) guessed.add(to);
}

const BODIES = new Set(["body", "thenBody", "elseBody", "catchBody"]);
const TYPE_KEYS = new Set(["type", "returns", "elementType"]);

/**
 * Gives a freshly parsed program the ids of the program it was printed from, matched by name
 * and shape, so notes, breakpoints and block positions stay put. Types text can't show (a Color
 * prints as `string`) are kept too.
 */
export function reconcile(
  old: Program,
  next: Program,
  selfName?: string,
  idsOut = new Map<string, string>(),
): Program {
  return withClasses(next.classes, () => reconcileIds(old, next, selfName, idsOut));
}

function reconcileIds(
  old: Program,
  next: Program,
  selfName: string | undefined,
  idsOut: Map<string, string>,
): Program {
  const ids: Ids = Object.assign(idsOut, { selfName, notes: old.notes ?? {} });
  const pair = (a: unknown, b: unknown) => walk(a, b, ids);

  byName(old.records, next.records, pair);
  byName(old.globals, next.globals, pair);
  byName(old.functions, next.functions, pair);
  byName(old.stores ?? [], next.stores ?? [], pair);
  byName(old.classes ?? [], next.classes ?? [], (a, b) => {
    ids.set(b.id, a.id);
    const key = (m: { kind: string; name?: string }) => `${m.kind}:${m.name ?? ""}`;
    const olds = new Map(a.members.map((m) => [key(m), m]));
    for (const member of b.members) {
      const match = olds.get(key(member));
      if (match) pair(match, member);
    }
  });
  const used = new Set<Script>();
  for (const script of next.scripts) {
    const same = old.scripts.filter((s) => !used.has(s) && eventKey(s) === eventKey(script));
    const match = same.find((s) => !!s.disabled === !!script.disabled) ?? same[0];
    if (!match) continue;
    used.add(match);
    pair(match, script);
  }

  // remap copies the tree with the same shape.
  const program = remap(next, ids) as Program;
  liftNotes(program, old.notes ?? {});
  keepNoteViews(program, old.noteViews);
  return program;
}

function byName<T extends { name: string }>(olds: T[], news: T[], pair: (a: T, b: T) => void) {
  for (const item of news) {
    const match = olds.find((o) => o.name === item.name);
    if (match) pair(match, item);
  }
}

function eventKey(script: Script) {
  const { event } = script;
  return JSON.stringify([{ ...event, params: undefined }, fromCopies(event)]);
}

function isObject(value: unknown): value is Node {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Programs are walked as plain trees: anything with a `kind` is a node of that kind.
const isType = (value: unknown): value is Type => isObject(value) && typeof value.kind === "string";
const isExpr = (value: unknown): value is Expr => isObject(value) && typeof value.kind === "string";

function walk(a: unknown, b: unknown, ids: Ids) {
  if (!isObject(a) || !isObject(b)) return;
  if (a.kind !== b.kind) return;
  if (!("id" in b) && "name" in b && a.name !== b.name) return;
  if (typeof a.id === "string" && typeof b.id === "string") ids.set(b.id, a.id);
  if (b.node === SELF && ids.selfName && a.node === ids.selfName) b.node = a.node;
  for (const [key, value] of Object.entries(b)) {
    const before = a[key];
    if (before === undefined) continue;
    if (negated(before, value)) {
      b[key] = before;
      continue;
    }
    if (BODIES.has(key) && Array.isArray(value) && Array.isArray(before)) {
      matchBody(before, value, ids);
    } else if (key === "elementType" && isType(value) && isType(before)) {
      if (guessed.has(b) && Array.isArray(b.items) && fits(before, b.items)) b[key] = before;
      else b[key] = mergeType(before, value, false);
    } else if (TYPE_KEYS.has(key) && isType(value) && !("id" in value) && isType(before)) {
      b[key] = mergeType(before, value, false);
    } else if (key === "value" && isType(value) && !("id" in value) && isType(before)) {
      b[key] = mergeType(before, value, true);
    } else if (Array.isArray(value) && Array.isArray(before)) {
      value.forEach((item, i) => {
        if (negated(before[i], item)) value[i] = before[i];
        else walk(before[i], item, ids);
      });
    } else if (isObject(value)) {
      walk(before, value, ids);
    }
  }
  // A `let` prints the type its value implies, which it didn't have to say.
  if (b.kind === "let" && a.type === undefined && isType(b.type) && isExpr(b.value)) {
    const implied = impliedType(b.value);
    if (implied && sameType(implied, b.type)) delete b.type;
  }
}

// `negate 1` prints as `-1`, which reads back as the number -1.
function negated(old: unknown, next: unknown): boolean {
  if (!isObject(old) || !isObject(next) || next.kind !== "number") return false;
  const operand = isObject(old.operand) ? old.operand : undefined;
  return (
    old.kind === "unary" &&
    old.op === "negate" &&
    operand?.kind === "number" &&
    typeof operand.value === "number" &&
    next.value === -operand.value
  );
}

function fits(element: Type, items: Expr[]) {
  return items.every((item) => {
    const type = literalOf(item);
    return !type || assignable(element, type);
  });
}

function literalOf(item: Expr): Type | undefined {
  if (item.kind === "number") return { kind: "number" };
  if (item.kind === "text") return { kind: "text" };
  if (item.kind === "boolean") return { kind: "boolean" };
  if (item.kind === "record") return { kind: "record", name: item.name };
  if (item.kind === "new") return { kind: "instance", name: item.name };
  return undefined;
}

/** The text view prints a Color as `string`, and a list's item type only sometimes. */
function mergeType(old: Type, next: Type, loose: boolean): Type {
  if (next.kind === "text" && old.kind === "color") return old;
  if (loose && next.kind === "any") return old;
  if (next.kind === "list" && old.kind === "list")
    return { kind: "list", element: mergeType(old.element, next.element, loose) };
  return next;
}

// Exact matches first; edited statements pair up by kind in the gaps between them.
// `negate 1` reads back as the number -1, so both sign the same.
function signature(stmt: Stmt): string {
  return JSON.stringify(stmt, (key, value: unknown) => {
    // A list's item type may be a guess from its items, so the items alone sign it.
    if (key === "id" || key === "elementType") return undefined;
    if (isObject(value) && value.kind === "unary" && value.op === "negate") {
      const operand = value.operand;
      if (isObject(operand) && operand.kind === "number" && typeof operand.value === "number")
        return { kind: "number", value: -operand.value };
    }
    // Comments in a row print as one run, which reads back as one comment.
    if (Array.isArray(value)) return joinComments(value);
    // Blocks and text build the same node with its keys in different orders.
    return isObject(value)
      ? Object.fromEntries(Object.entries(value).sort(([x], [y]) => (x < y ? -1 : 1)))
      : value;
  });
}

// The new comments that are a block's note, when a comment block has the same words.
function notesAmong(olds: Stmt[], news: Stmt[], notes: Record<string, string>): Set<Stmt> {
  const found = new Set<Stmt>();
  const count = (body: Stmt[], text: string) =>
    body.filter((s) => s.kind === "comment" && s.text.trim() === text).length;
  for (const old of olds) {
    const text = notes[old.id]?.trim();
    if (text === undefined || !count(olds, text)) continue;
    const taken = [...found].filter((s) => s.kind === "comment" && s.text.trim() === text).length;
    if (count(news, text) - taken <= count(olds, text)) continue;
    const spots = news.filter(
      (s, j) =>
        s.kind === "comment" &&
        s.text.trim() === text &&
        !found.has(s) &&
        news[j + 1]?.kind === old.kind,
    );
    const above =
      spots.find((s) => signature(news[news.indexOf(s) + 1]!) === signature(old)) ?? spots[0];
    if (above) found.add(above);
  }
  return found;
}

function joinComments(items: unknown[]): unknown[] {
  const out: unknown[] = [];
  for (const item of items) {
    const last = out.at(-1);
    if (isComment(item) && isComment(last))
      out[out.length - 1] = { ...last, text: `${last.text}\n${item.text}` };
    else out.push(item);
  }
  return out;
}

const isComment = (value: unknown): value is Stmt & { kind: "comment" } =>
  isObject(value) && value.kind === "comment";

// Statements pair up by their longest common run, then leftovers of a kind pair in order between them.
function matchBody(olds: Stmt[], news: Stmt[], ids: Ids) {
  splitComments(olds, news, ids.notes ?? {});
  // A block's note is part of it: the `//` lines above a statement are its note when an old one
  // with the same signature had that note.
  const notes = ids.notes ?? {};
  const a = olds.map((o) => `${signature(o)}\n${notes[o.id]?.trim() ?? ""}`);
  const lifted = notesAmong(olds, news, notes);
  const b = news.map((n, j) => {
    if (lifted.has(n)) return `note ${j}`;
    const sig = signature(n);
    const above = news[j - 1];
    const note =
      above?.kind === "comment" &&
      olds.some((o) => notes[o.id]?.trim() === above.text.trim() && signature(o) === sig)
        ? above.text.trim()
        : "";
    return `${sig}\n${note}`;
  });
  const table = Array.from({ length: a.length + 1 }, () =>
    Array.from({ length: b.length + 1 }, () => 0),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      table[i]![j] =
        a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) i++;
    else j++;
  }
  // An unchanged statement that moved is still an exact match, wherever it went.
  const taken = new Set<Stmt>(pairs.map(([i]) => olds[i]!));
  const moved = new Map<Stmt, Stmt>();
  const paired = new Set(pairs.map(([, j]) => j));
  b.forEach((sig, j) => {
    if (paired.has(j)) return;
    const i = a.findIndex((s, i) => s === sig && !taken.has(olds[i]!));
    if (i < 0) return;
    taken.add(olds[i]!);
    moved.set(news[j]!, olds[i]!);
  });
  const end: [number, number] = [olds.length, news.length];
  let lastOld = 0;
  let lastNew = 0;
  for (const [i, j] of [...pairs, end]) {
    const gap = olds.slice(lastOld, i);
    for (const stmt of news.slice(lastNew, j)) {
      const match = moved.get(stmt) ?? gap.find((o) => !taken.has(o) && o.kind === stmt.kind);
      if (!match) continue;
      taken.add(match);
      walk(match, stmt, ids);
    }
    if (i < olds.length) walk(olds[i], news[j], ids);
    lastOld = i + 1;
    lastNew = j + 1;
  }
}

// Comment blocks one after another print as one run of `//` lines: split the run as it was.
function splitComments(olds: Stmt[], news: Stmt[], notes: Record<string, string>) {
  for (let j = 0; j < news.length; j++) {
    const stmt = news[j]!;
    if (stmt.kind !== "comment" || olds.some((o) => o.kind === "comment" && o.text === stmt.text))
      continue;
    for (let i = 0; i < olds.length; i++) {
      const run: string[] = [];
      for (let k = i; ; k++) {
        const old = olds[k];
        // The run may end with the next block's note, printed right below it.
        const note = old && old.kind !== "comment" ? notes[old.id] : undefined;
        if (note !== undefined && run.length && `${run.join("\n")}\n${note}` === stmt.text) {
          run.push(note);
        } else if (old?.kind !== "comment") break;
        else run.push(old.text);
        if (run.length > 1 && run.join("\n") === stmt.text) {
          const parts = run.map((text, n): Stmt => ({
            kind: "comment",
            id: n ? `${stmt.id}~${n}` : stmt.id,
            text,
          }));
          news.splice(j, 1, ...parts);
          j += parts.length - 1;
          i = olds.length;
          break;
        }
      }
    }
  }
}

function remap(value: unknown, ids: Ids): unknown {
  if (Array.isArray(value)) return value.map((v) => remap(v, ids));
  if (!isObject(value)) return value;
  const out: Node = {};
  for (const [key, v] of Object.entries(value)) {
    if (key === "id" && typeof v === "string") out[key] = ids.get(v) ?? v;
    else if ((key === "notes" || key === "noteViews") && isObject(v))
      out[key] = Object.fromEntries(
        Object.entries(v).map(([id, text]) => [ids.get(id) ?? id, text]),
      );
    else if (key === "comments" && isObject(v))
      out[key] = Object.fromEntries(
        Object.entries(v).map(([place, text]) => {
          const [, at = "", id = ""] = /^((?:after|end):)?(.*)$/.exec(place)!;
          return [at + (ids.get(id) ?? id), text];
        }),
      );
    else out[key] = remap(v, ids);
  }
  return out;
}

// Text can't show how a bubble was left: keep it for the notes that are still there.
function keepNoteViews(program: Program, views: Program["noteViews"]) {
  if (!views || !program.notes) return;
  const kept = Object.fromEntries(Object.entries(views).filter(([id]) => program.notes![id]));
  if (Object.keys(kept).length) program.noteViews = kept;
}

// A block's note prints as `//` lines above it, which read back as a comment block: put it back.
function liftNotes(program: Program, oldNotes: Record<string, string>) {
  const notes = { ...program.notes };
  const visit = (body: Stmt[]) => {
    for (let i = 0; i < body.length; i++) {
      const stmt = body[i]!;
      for (const [key, value] of Object.entries(stmt))
        if (BODIES.has(key) && Array.isArray(value)) visit(value);
      const next = body[i + 1];
      if (stmt.kind !== "comment" || !next) continue;
      const note = oldNotes[next.id];
      if (note === undefined || notes[next.id] !== undefined) continue;
      if (stmt.text === note) {
        body.splice(i, 1);
        i--;
      } else if (stmt.text.endsWith(`\n${note}`)) {
        body[i] = { ...stmt, text: stmt.text.slice(0, -note.length - 1) };
      } else continue;
      notes[next.id] = note;
    }
  };
  for (const fn of program.functions) visit(fn.body);
  for (const script of program.scripts) visit(script.body);
  for (const decl of program.classes ?? [])
    for (const member of decl.members) if (member.kind !== "field") visit(member.body);
  if (Object.keys(notes).length) program.notes = notes;
}

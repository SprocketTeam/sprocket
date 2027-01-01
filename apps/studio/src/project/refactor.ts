import {
  arityOf,
  check,
  describeType,
  eventParams,
  fromCopies,
  identifierOf,
  isTextLike,
  types,
  type ClassDecl,
  type Expr,
  type FieldInit,
  type FunctionDecl,
  type Param,
  type Program,
  type RecordDecl,
  type SceneInfo,
  type Stmt,
  type Type,
} from "@sprocket/lang";
import { newId } from "../id";

const id = () => newId();

interface Mappers {
  expr?: (expr: Expr) => Expr;
  stmt?: (stmt: Stmt, shadowed: ReadonlySet<string>) => Stmt;
  type?: (type: Type) => Type;
  variable?: (expr: Extract<Expr, { kind: "var" }>, shadowed: ReadonlySet<string>) => Expr;
}

function mapType(type: Type, m: Mappers): Type {
  const inner: Type =
    type.kind === "list" ? { kind: "list", element: mapType(type.element, m) } : type;
  return m.type ? m.type(inner) : inner;
}

function mapExpr(expr: Expr, m: Mappers, shadowed: ReadonlySet<string>): Expr {
  const go = (e: Expr) => mapExpr(e, m, shadowed);
  let out: Expr;
  switch (expr.kind) {
    case "var":
      out = m.variable ? m.variable(expr, shadowed) : expr;
      break;
    case "binary":
      out = { ...expr, left: go(expr.left), right: go(expr.right) };
      break;
    case "unary":
      out = { ...expr, operand: go(expr.operand) };
      break;
    case "conditional":
      out = {
        ...expr,
        condition: go(expr.condition),
        // oxlint-disable-next-line unicorn/no-thenable -- `then` is the tree's branch field, never awaited
        then: go(expr.then),
        otherwise: go(expr.otherwise),
      };
      break;
    case "call":
    case "extension":
    case "new":
    case "staticCall":
      out = { ...expr, args: expr.args.map(go) };
      break;
    case "method":
      out = { ...expr, target: go(expr.target), args: expr.args.map(go) };
      break;
    case "list":
      out = { ...expr, elementType: mapType(expr.elementType, m), items: expr.items.map(go) };
      break;
    case "record":
      out = { ...expr, fields: expr.fields.map((f) => ({ ...f, value: go(f.value) })) };
      break;
    case "field":
      out = { ...expr, target: go(expr.target) };
      break;
    case "index":
      out = { ...expr, target: go(expr.target), index: go(expr.index) };
      break;
    case "isA":
      out = { ...expr, node: go(expr.node) };
      break;
    default:
      out = expr;
  }
  return m.expr ? m.expr(out) : out;
}

function mapBody(stmts: Stmt[], m: Mappers, outer: ReadonlySet<string>): Stmt[] {
  const shadowed = new Set(outer);
  return stmts.map((stmt) => {
    const mapped = mapStmt(stmt, m, shadowed);
    if (stmt.kind === "let") shadowed.add(stmt.name);
    return mapped;
  });
}

function mapStmt(stmt: Stmt, m: Mappers, shadowed: ReadonlySet<string>): Stmt {
  const e = (x: Expr) => mapExpr(x, m, shadowed);
  const body = (b: Stmt[], extra?: string) =>
    mapBody(b, m, extra ? new Set([...shadowed, extra]) : shadowed);
  const values = (inits: FieldInit[] | undefined) =>
    inits && { values: inits.map((v) => ({ ...v, value: e(v.value) })) };
  let out: Stmt;
  switch (stmt.kind) {
    case "let":
      out = { ...stmt, value: e(stmt.value), ...(stmt.type && { type: mapType(stmt.type, m) }) };
      break;
    case "set":
      out = { ...stmt, value: e(stmt.value) };
      break;
    case "setField":
      out = { ...stmt, target: e(stmt.target), value: e(stmt.value) };
      break;
    case "setIndex":
      out = { ...stmt, target: e(stmt.target), index: e(stmt.index), value: e(stmt.value) };
      break;
    case "setProp":
    case "setStatic":
      out = { ...stmt, value: e(stmt.value) };
      break;
    case "super":
      out = { ...stmt, args: stmt.args.map(e) };
      break;
    case "expr":
      out = { ...stmt, expr: e(stmt.expr) };
      break;
    case "if":
      out = {
        ...stmt,
        condition: e(stmt.condition),
        thenBody: body(stmt.thenBody),
        elseBody: body(stmt.elseBody),
      };
      break;
    case "while":
      out = { ...stmt, condition: e(stmt.condition), body: body(stmt.body) };
      break;
    case "repeat":
      out = { ...stmt, times: e(stmt.times), body: body(stmt.body) };
      break;
    case "count":
      out = {
        ...stmt,
        from: e(stmt.from),
        to: e(stmt.to),
        body: body(stmt.body, stmt.item),
      };
      break;
    case "break":
    case "continue":
      out = stmt;
      break;
    case "forEach":
      out = { ...stmt, list: e(stmt.list), body: body(stmt.body, stmt.item) };
      break;
    case "forever":
      out = { ...stmt, body: body(stmt.body) };
      break;
    case "extension":
      out = {
        ...stmt,
        args: stmt.args.map(e),
        body: body(stmt.body),
        ...(stmt.catchBody && { catchBody: body(stmt.catchBody) }),
      };
      break;
    case "return":
      out = stmt.value ? { ...stmt, value: e(stmt.value) } : stmt;
      break;
    case "clone":
    case "deleteClone":
    case "comment":
    case "subscene":
      out = stmt;
      break;
    case "nodeCall":
      out = stmt.args ? { ...stmt, args: stmt.args.map(e) } : stmt;
      break;
    case "changeScene":
      out = stmt.to ? { ...stmt, to: e(stmt.to) } : stmt;
      break;
    case "switchSubscene":
      out = { ...stmt, to: e(stmt.to) };
      break;
    case "playSound":
    case "stopSound":
      out = { ...stmt, sound: e(stmt.sound) };
      break;
    case "spawn":
      out = { ...stmt, x: e(stmt.x), y: e(stmt.y), ...values(stmt.values) };
      break;
    case "spawnIn":
      out = { ...stmt, ...values(stmt.values) };
      break;
    case "tween":
      out = { ...stmt, to: e(stmt.to), seconds: e(stmt.seconds) };
      break;
  }
  return m.stmt ? m.stmt(out, shadowed) : out;
}

export function mapProgram(program: Program, m: Mappers): Program {
  const params = (ps: Param[]) => ps.map((p) => ({ ...p, type: mapType(p.type, m) }));
  const none = new Set<string>();
  return {
    records: program.records.map((r) => ({ ...r, fields: params(r.fields) })),
    ...(program.stores && {
      stores: program.stores.map((s) => ({ ...s, value: mapType(s.value, m) })),
    }),
    globals: program.globals.map((g) => mapStmt(g, m, none) as typeof g),
    functions: program.functions.map((f) => ({
      ...f,
      params: params(f.params),
      returns: mapType(f.returns, m),
      body: mapBody(f.body, m, new Set(f.params.map((p) => p.name))),
    })),
    scripts: program.scripts.map((s) => ({
      ...s,
      ...(s.event.kind === "signal" && {
        event: { ...s.event, params: params(s.event.params) },
      }),
      body: mapBody(s.body, m, new Set(eventParams(s.event).map((p) => p.name))),
    })),
    ...(program.notes && { notes: program.notes }),
    ...(program.noteViews && { noteViews: program.noteViews }),
    ...(program.comments && { comments: program.comments }),
    ...(program.classes && {
      classes: program.classes.map((c) => ({
        ...c,
        members: c.members.map((member) => {
          if (member.kind === "field")
            return {
              ...member,
              type: mapType(member.type, m),
              ...(member.value && { value: mapExpr(member.value, m, none) }),
            };
          const inner = new Set(member.params.map((p) => p.name));
          const body = mapBody(member.body, m, inner);
          return member.kind === "method"
            ? {
                ...member,
                params: params(member.params),
                returns: mapType(member.returns, m),
                body,
              }
            : { ...member, params: params(member.params), body };
        }),
      })),
    }),
  };
}

export function renameSceneRefs(program: Program, from: string, to: string): Program {
  const type = identifierOf(from);
  const isClass = program.classes?.some((c) => c.name === type);
  const { values } = check(program);
  const mapped = mapProgram(program, {
    type: (t) =>
      t.kind === "instance" && t.name === type && !isClass ? types.instance(identifierOf(to)) : t,
    expr: (e) =>
      e.kind === "isA" && e.scene === from
        ? { ...e, scene: to }
        : e.kind === "text" && e.value === from && values.get(e.id)?.kind === "scene"
          ? { ...e, value: to }
          : e,
    stmt: (s) =>
      (s.kind === "changeScene" || s.kind === "spawn" || s.kind === "spawnIn") && s.scene === from
        ? { ...s, scene: to }
        : s,
  });
  return {
    ...mapped,
    scripts: mapped.scripts.map((s) =>
      s.event.kind === "signal" && s.event.node === from && fromCopies(s.event)
        ? { ...s, event: { ...s.event, node: to } }
        : s,
    ),
  };
}

export const renameNodeRefs = (program: Program, from: string, to: string): Program =>
  renameNodesIn(program, new Map([[from, to]]));

/** Renames several nodes at once, so one can take a name another is giving up. */
export function renameNodesIn(program: Program, names: ReadonlyMap<string, string>): Program {
  const mapped = mapProgram(program, {
    expr: (e) => (e.kind === "prop" && names.has(e.node) ? { ...e, node: names.get(e.node)! } : e),
    stmt: (s) =>
      (s.kind === "setProp" ||
        s.kind === "nodeCall" ||
        s.kind === "clone" ||
        s.kind === "tween" ||
        s.kind === "spawnIn") &&
      s.node !== undefined &&
      names.has(s.node)
        ? { ...s, node: names.get(s.node)! }
        : s,
  });
  return renameEventNodes(mapped, names);
}

/** Renames only the nodes whose signals the scripts wait for. */
export const renameEventNodes = (
  program: Program,
  names: ReadonlyMap<string, string>,
): Program => ({
  ...program,
  scripts: program.scripts.map((s) =>
    s.event.kind === "signal" && !fromCopies(s.event) && names.has(s.event.node)
      ? { ...s, event: { ...s.event, node: names.get(s.event.node)! } }
      : s,
  ),
});

/** Props read, set or tweened under another name: `move` gives the new one, if it has one. */
export function renamePropRefs(
  program: Program,
  move: (node: string, name: string) => string | undefined,
): Program {
  return mapProgram(program, {
    expr: (e) => (e.kind === "prop" ? { ...e, name: move(e.node, e.name) ?? e.name } : e),
    stmt: (s) =>
      s.kind === "setProp" || s.kind === "tween"
        ? { ...s, name: move(s.node, s.name) ?? s.name }
        : s,
  });
}

export function renameSoundRefs(program: Program, from: string, to: string): Program {
  const { values } = check(program);
  return mapProgram(program, {
    expr: (e) =>
      e.kind === "text" && e.value === from && values.get(e.id)?.kind === "sound"
        ? { ...e, value: to }
        : e,
    stmt: (s) =>
      (s.kind === "playSound" || s.kind === "stopSound") &&
      s.sound.kind === "text" &&
      s.sound.value === from
        ? { ...s, sound: { ...s.sound, value: to } }
        : s,
  });
}

const BUS_CALLS = new Set([
  "setVolume",
  "changeVolume",
  "volumeOf",
  "muteBus",
  "unmuteBus",
  "busMuted",
]);

const busNamed = (e: Expr) => {
  const first = e.kind === "call" && BUS_CALLS.has(e.name) ? e.args[0] : undefined;
  return first?.kind === "text" ? first : undefined;
};

/** How many times a program names one of these buses in text. */
export function countBusRefs(program: Program, names: ReadonlySet<string>): number {
  let count = 0;
  mapProgram(program, {
    expr: (e) => {
      const named = busNamed(e);
      if (named && names.has(named.value)) count++;
      return e;
    },
  });
  return count;
}

/** Where scripts name a bus in text, the bus `moves` says it went to. */
export function renameBusRefs(program: Program, moves: ReadonlyMap<string, string>): Program {
  return mapProgram(program, {
    expr: (e) => {
      const first = busNamed(e);
      const to = first && moves.get(first.value);
      return e.kind === "call" && first && to !== undefined
        ? { ...e, args: [{ ...first, value: to }, ...e.args.slice(1)] }
        : e;
    },
  });
}

export function defaultValue(type: Type, records: RecordDecl[]): Expr {
  switch (type.kind) {
    case "number":
      return { kind: "number", id: id(), value: 0 };
    case "text":
    case "image":
    case "font":
    case "sound":
    case "scene":
      return { kind: "text", id: id(), value: "" };
    case "color":
      return { kind: "text", id: id(), value: "#000000" };
    case "boolean":
      return { kind: "boolean", id: id(), value: false };
    case "list":
      return { kind: "list", id: id(), elementType: type.element, items: [] };
    case "record": {
      const decl = records.find((r) => r.name === type.name);
      return {
        kind: "record",
        id: id(),
        name: type.name,
        fields: (decl?.fields ?? []).map((f) => ({
          name: f.name,
          value: defaultValue(f.type, records),
        })),
      };
    }
    case "union":
      return defaultValue(type.options[0]!, records);
    case "any":
    case "void":
    case "store":
    case "instance":
      return { kind: "hole", id: id() };
  }
}

export interface VariableSpec {
  name: string;
  type: Type;
  initial?: number | string | boolean;
  /** Leaves the value it starts with as it is. */
  keepValue?: boolean;
  saved?: boolean;
  /** The extension variable kind that keeps it, like `cloud`; empty for none. */
  storage?: string;
}

function initialValue(spec: VariableSpec, records: RecordDecl[]): Expr {
  if (spec.initial !== undefined) {
    if (spec.type.kind === "number")
      return { kind: "number", id: id(), value: Number(spec.initial) };
    if (isTextLike(spec.type)) return { kind: "text", id: id(), value: String(spec.initial) };
    if (spec.type.kind === "boolean")
      return { kind: "boolean", id: id(), value: Boolean(spec.initial) };
  }
  return defaultValue(spec.type, records);
}

export function saveVariable(program: Program, spec: VariableSpec, previous?: string): Program {
  const renamed =
    previous && previous !== spec.name ? renameVariable(program, previous, spec.name) : program;
  const before = renamed.globals.find((g) => g.name === spec.name);
  const global = {
    kind: "let" as const,
    id: before?.id ?? id(),
    name: spec.name,
    type: spec.type,
    value: before && spec.keepValue ? before.value : initialValue(spec, program.records),
    ...(before?.public && { public: true }),
    ...(before?.static && { static: true }),
    ...((spec.saved ?? before?.saved) && { saved: true }),
    ...(spec.saved !== false &&
      (spec.storage ?? before?.storage) && {
        saved: true,
        storage: spec.storage ?? before?.storage,
      }),
  };
  const exists = renamed.globals.some((g) => g.name === spec.name);
  return {
    ...renamed,
    globals: exists
      ? renamed.globals.map((g) => (g.name === spec.name ? global : g))
      : [...renamed.globals, global],
  };
}

export type NewVariable = "local" | "script" | "saved";

/** The one type that leaves the fewest problems wherever the name is used, for a variable that nothing makes. */
export function missingType(program: Program, name: string, scene: SceneInfo): Type | undefined {
  const tried = [types.number, types.text, types.boolean].map((type) => ({
    type,
    problems: check(saveVariable(program, { name, type }), scene).diagnostics.length,
  }));
  const fewest = Math.min(...tried.map((t) => t.problems));
  const best = tried.filter((t) => t.problems === fewest);
  return best.length === 1 ? best[0]!.type : undefined;
}

/** Makes the variable that a statement or a value uses and nothing makes: right above it, or for the script. */
export function createMissingVariable(
  program: Program,
  name: string,
  kind: NewVariable,
  type: Type | undefined,
  /** The statement a local one goes above. */
  above?: string,
): { program: Program; id: string } | null {
  if (kind !== "local") {
    const made = saveVariable(program, {
      name,
      type: type ?? types.number,
      saved: kind === "saved",
    });
    return { program: made, id: made.globals.find((g) => g.name === name)!.id };
  }
  const made: Stmt = {
    kind: "let",
    id: id(),
    name,
    value: type ? defaultValue(type, program.records) : { kind: "hole", id: id() },
  };
  let placed = false;
  // Statement lists are in events, functions, methods, and other statements, so every list is looked at.
  const visit = <T>(value: T): T => {
    if (placed || !value || typeof value !== "object") return value;
    if (Array.isArray(value)) {
      const at = value.findIndex((item: { id?: string } | null) => item?.id === above);
      if (at >= 0) {
        placed = true;
        return value.toSpliced(at, 0, made) as T;
      }
      return value.map(visit) as T;
    }
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, visit(v)])) as T;
  };
  const next = visit(program);
  return placed ? { program: next, id: made.id } : null;
}

export function freshVariableName(program: Program) {
  const taken = new Set(
    [
      ...program.globals,
      ...(program.stores ?? []),
      ...program.functions,
      ...program.records,
      ...(program.classes ?? []),
    ].map((d) => d.name),
  );
  let name = "variable";
  for (let n = 2; taken.has(name); n++) name = `variable${n}`;
  return name;
}

function usesVariable(program: Program, name: string): boolean {
  let used = false;
  mapProgram(program, {
    variable: (v, shadowed) => {
      if (v.name === name && !shadowed.has(name)) used = true;
      return v;
    },
    stmt: (s, shadowed) => {
      if (s.kind === "set" && s.name === name && !shadowed.has(name)) used = true;
      return s;
    },
  });
  return used;
}

/** A script variable renamed on its own block: what used the old name follows, unless either name is also something else's. */
export function followVariables(before: Program, after: Program): Program {
  let result = after;
  for (const g of after.globals) {
    const old = before.globals.find((o) => o.id === g.id)?.name;
    if (!old || !g.name || old === g.name) continue;
    if (after.globals.some((o) => o.id !== g.id && (o.name === old || o.name === g.name))) continue;
    if (usesVariable(result, old)) result = renameVariable(result, old, g.name);
  }
  return result;
}

export function deleteVariable(program: Program, name: string): Program {
  return { ...program, globals: program.globals.filter((g) => g.name !== name) };
}

export function renameVariable(program: Program, from: string, to: string): Program {
  const mapped = mapProgram(program, {
    variable: (v, shadowed) => (v.name === from && !shadowed.has(from) ? { ...v, name: to } : v),
    stmt: (s, shadowed) =>
      s.kind === "set" && s.name === from && !shadowed.has(from) ? { ...s, name: to } : s,
  });
  return {
    ...mapped,
    globals: mapped.globals.map((g) => (g.name === from ? { ...g, name: to } : g)),
    ...(mapped.stores && {
      stores: mapped.stores.map((s) => (s.name === from ? { ...s, name: to } : s)),
    }),
  };
}

export interface StoreSpec {
  name: string;
  value: Type;
}

export function saveStore(program: Program, spec: StoreSpec, previous?: string): Program {
  const renamed =
    previous && previous !== spec.name ? renameVariable(program, previous, spec.name) : program;
  const stores = renamed.stores ?? [];
  const existing = stores.find((s) => s.name === (previous ?? spec.name));
  const decl = { id: existing?.id ?? id(), name: spec.name, value: spec.value };
  return {
    ...renamed,
    stores: existing ? stores.map((s) => (s === existing ? decl : s)) : [...stores, decl],
  };
}

export function deleteStore(program: Program, name: string): Program {
  return { ...program, stores: (program.stores ?? []).filter((s) => s.name !== name) };
}

export interface FunctionSpec {
  name: string;
  params: Param[];
  returns: Type;
  from: number[];
}

export function saveFunction(program: Program, spec: FunctionSpec, previousId?: string): Program {
  const existing = previousId ? program.functions.find((f) => f.id === previousId) : undefined;
  const previous = existing?.name;
  const decl: FunctionDecl = {
    id: existing?.id ?? id(),
    name: spec.name,
    params: spec.params,
    returns: spec.returns,
    body: existing?.body ?? [],
  };
  const functions = existing
    ? program.functions.map((f) => (f === existing ? decl : f))
    : [...program.functions, decl];
  if (!existing) return { ...program, functions };
  // With two functions of one name, a call can't say which it meant: leave calls alone.
  if (functions.some((f) => f !== decl && f.name === previous)) return { ...program, functions };
  return mapProgram(
    { ...program, functions },
    {
      expr: (e) =>
        e.kind === "call" && e.name === previous
          ? {
              ...e,
              name: spec.name,
              args: remapArgs(e.args, spec),
            }
          : e,
    },
  );
}

function remapArgs(args: Expr[], spec: FunctionSpec): Expr[] {
  const hole = (): Expr => ({ kind: "hole", id: id() });
  const { required } = arityOf(spec.params);
  const mapped = spec.from.map((old) => (old >= 0 && args[old]) || undefined);
  while (mapped.length > required && mapped.at(-1) === undefined) mapped.pop();
  return mapped.map((arg) => arg ?? hole());
}

export function freshFunctionName(program: Program, base = "doSomething") {
  const taken = new Set(program.functions.map((f) => f.name));
  const stem = base.replace(/\d+$/, "") || base;
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${stem}${n}`)) return `${stem}${n}`;
}

/** A function and its calls; with another function of its name, a call can't say which it meant, so calls stay. */
export function renameFunction(program: Program, functionId: string, to: string): Program {
  const from = program.functions.find((f) => f.id === functionId)?.name;
  if (from === undefined) return program;
  const functions = program.functions.map((f) => (f.id === functionId ? { ...f, name: to } : f));
  if (functions.some((f) => f.name === from)) return { ...program, functions };
  return mapProgram(
    { ...program, functions },
    { expr: (e) => (e.kind === "call" && e.name === from ? { ...e, name: to } : e) },
  );
}

export function deleteFunction(program: Program, name: string): Program {
  return { ...program, functions: program.functions.filter((f) => f.name !== name) };
}

export interface RecordSpec {
  name: string;
  fields: Param[];
  from: (string | null)[];
}

export function saveRecord(program: Program, spec: RecordSpec, previous?: string): Program {
  const existing = previous ? program.records.find((r) => r.name === previous) : undefined;
  const decl: RecordDecl = { id: existing?.id ?? id(), name: spec.name, fields: spec.fields };
  const records = existing
    ? program.records.map((r) => (r === existing ? decl : r))
    : [...program.records, decl];
  if (!existing) return { ...program, records };

  const oldName = existing.name;
  const renames = new Map<string, string>();
  spec.from.forEach((old, i) => old && renames.set(old, spec.fields[i]!.name));
  // Field accesses only know their record through the checker.
  const typesById = check(program).types;
  const ofThisRecord = (target: Expr) => {
    const t = typesById.get(target.id);
    return t?.kind === "record" && t.name === oldName;
  };
  const renameField = (name: string) => renames.get(name) ?? name;

  return mapProgram(
    { ...program, records },
    {
      type: (t) => (t.kind === "record" && t.name === oldName ? types.record(spec.name) : t),
      expr: (e) => {
        if (e.kind === "record" && e.name === oldName) {
          return {
            ...e,
            name: spec.name,
            fields: spec.fields.map((field, i) => {
              const old = spec.from[i];
              const value = old ? e.fields.find((f) => f.name === old)?.value : undefined;
              return { name: field.name, value: value ?? { kind: "hole", id: id() } };
            }),
          };
        }
        if (e.kind === "field" && ofThisRecord(e.target))
          return { ...e, name: renameField(e.name) };
        return e;
      },
      stmt: (s) =>
        s.kind === "setField" && ofThisRecord(s.target) ? { ...s, name: renameField(s.name) } : s,
    },
  );
}

export function deleteRecord(program: Program, name: string): Program {
  return { ...program, records: program.records.filter((r) => r.name !== name) };
}

const learning = () => typeof location !== "undefined" && location.pathname.startsWith("/lesson");

const FROM_PROJECT = [types.image, types.font, types.sound, types.scene];

export function typeChoices(
  records: RecordDecl[],
  current?: Type,
  classes: ClassDecl[] = [],
): Type[] {
  const base: Type[] = [
    types.number,
    types.text,
    types.boolean,
    ...FROM_PROJECT,
    ...records.map((r) => types.record(r.name)),
    ...classes.map((c) => types.instance(c.name)),
  ];
  const all = [
    ...(current && current.kind !== "void" ? [current] : []),
    ...base,
    ...base.map(types.list),
    types.any,
  ];
  return [...new Map(all.map((t) => [typeKey(t), t])).values()];
}

export function typeLabel(type: Type): string {
  if (type.kind === "void") return "nothing";
  if (type.kind === "any") return learning() ? "any (no type, try a real one)" : "any (no type)";
  return describeType(type);
}

const TYPE_WORDS: Partial<Record<Type["kind"], string[]>> = {
  number: ["integer", "float", "decimal"],
  text: ["string", "words"],
  boolean: ["true", "false", "true/false", "true or false", "bool", "yes/no"],
  image: ["picture", "sprite", "costume"],
  color: ["colour"],
  void: ["void", "none"],
  any: ["unknown", "anything"],
};

/** Other words someone might search a type by. */
export function typeWords(type: Type): string[] {
  if (type.kind === "list") return ["array", ...typeWords(type.element).map((w) => `list of ${w}`)];
  if (type.kind === "union") return type.options.flatMap(typeWords);
  return TYPE_WORDS[type.kind] ?? [];
}

export function typeMatches(type: Type, query: string): boolean {
  const q = query.trim().toLowerCase();
  return [typeLabel(type), ...typeWords(type)].some((w) => w.toLowerCase().includes(q));
}

export function typeKey(type: Type): string {
  return JSON.stringify(type);
}

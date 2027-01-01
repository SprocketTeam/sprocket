import {
  ASSET_TYPES,
  FRAME_PARAMS,
  SELF,
  types,
  breaksOut,
  unionOf,
  withoutDisabled,
  type Access,
  type ClassDecl,
  type ClassMember,
  type CountMode,
  type DefaultValue,
  type Expr,
  type FunctionDecl,
  type LetStmt,
  type Param,
  type Program,
  type RecordDecl,
  type SceneInfo,
  type Script,
  type ScriptEvent,
  type Stmt,
  type StoreDecl,
  type Type,
  BUILTIN_RECORDS,
} from "../ast.ts";
import { copyNamed, fromCopies, sceneFromCode } from "../copies.ts";
import { codeName, identifierOf, mapNames, spacedNames } from "../names.ts";
import { SAVED_STORE, STORAGE_ID, STORE_TYPE } from "../builtins.ts";
import { check, methodKey } from "../check.ts";
import { EASES, isEase } from "../ease.ts";
import type {
  ParseOptions,
  ParseResult,
  TextProblem,
  TextSpans,
  TextWarning,
} from "../language.ts";
import { keepGuessed, markGuessed, reconcile } from "../reconcile.ts";
import { builtins } from "./builtins.ts";
import { printTypeScript } from "./print.ts";
import {
  parseSyntax,
  parseSyntaxExpression,
  SyntaxProblem,
  type SClass,
  type SExpr,
  type SFunction,
  type SMember,
  type SParam,
  type SStmt,
  type TypeNode,
} from "./syntax.ts";

const BINARY: Record<string, Expr & { kind: "binary" } extends { op: infer O } ? O : never> = {
  "+": "+",
  "-": "-",
  "*": "*",
  "/": "/",
  "%": "%",
  "&": "&",
  "|": "|",
  "^": "^",
  "<<": "<<",
  ">>": ">>",
  "===": "==",
  "==": "==",
  "!==": "!=",
  "!=": "!=",
  "<": "<",
  ">": ">",
  "<=": "<=",
  ">=": ">=",
  "&&": "and",
  "||": "or",
};

/** Modules the printer imports from itself: the runtime, scenes, the scene's nodes and Autoloads. */
function ownModule(module: string, scene?: SceneInfo) {
  if (["@sprocket/runtime", "./scenes", "./scene"].includes(module)) return true;
  return Object.values(scene?.nodes ?? {}).some((n) => n.module === module);
}

/** Reads TypeScript back into the program tree; text the tree can't hold is a problem naming it. */
export function parseTypeScript(typed: string, options: ParseOptions = {}): ParseResult {
  const directive = /^\s*(["'])use server\1;?/.exec(typed)?.[0] ?? "";
  const server = !!directive;
  // Blanked, so every place in the text stays where it was.
  const text = directive.replace(/\S/g, " ") + typed.slice(directive.length);
  for (const found of text.matchAll(/^import\s[^;]*?from\s*["']([^"']+)["']/gm)) {
    const module = found[1]!;
    if (ownModule(module, options.scene)) continue;
    const from = found.index;
    return {
      problem: {
        message: `Blocks from \`${module}\` can't be changed in TypeScript yet: edit them in Blocks.`,
        from,
        to: from + found[0].length,
      },
    };
  }
  const revived = uncomment(text, options);
  if (revived) {
    const result = readProgram(revived.text, options, server, revived.disabled);
    if (!result.problem) return result;
  }
  return readProgram(text, options, server);
}

interface Span {
  from: number;
  to: number;
}

/**
 * The text with the previous program's disabled blocks back as code, where they're still there as
 * it printed them. Blanks take the place of each `//`, so every place in the text stays the same.
 */
function uncomment(text: string, { previous, scene, className }: ParseOptions) {
  if (!previous || withoutDisabled(previous) === previous) return undefined;
  const { asyncFunctions } = check(previous, scene);
  const { disabled: printed = [], inDisabled = [] } = printTypeScript(
    previous,
    asyncFunctions,
    scene,
    { className },
  );
  const lines = text.split("\n");
  const starts: number[] = [];
  let at = 0;
  for (const line of lines) {
    starts.push(at);
    at += line.length + 1;
  }
  const disabled: Span[] = [];
  const revive = (block: string[]) => {
    const found = lines.findIndex((_, i) =>
      block.every((line, n) => lines[i + n]?.trim() === line),
    );
    if (found < 0) return false;
    const last = found + block.length - 1;
    for (let i = found; i <= last; i++)
      lines[i] = lines[i]!.replace(/\/\/ ?/, (slashes) => " ".repeat(slashes.length));
    disabled.push({ from: starts[found]!, to: starts[last]! + lines[last]!.length });
    return true;
  };
  // Outer blocks print after the ones inside them, and have to be uncommented first.
  for (let i = printed.length - 1; i >= 0; i--)
    if (!revive(printed[i]!)) for (const part of (inDisabled[i] ?? []).toReversed()) revive(part);
  return disabled.length ? { text: lines.join("\n"), disabled } : undefined;
}

function readProgram(
  text: string,
  options: ParseOptions,
  server: boolean,
  disabled: Span[] = [],
): ParseResult {
  try {
    const lowering = new Lowering(options, disabled, text);
    let parsed = lowering.program(parseSyntax(text));
    lowering.checkAwaits(parsed);
    const { spans: read, units: whole } = lowering;
    const warnings = lowering.warnings.length ? { warnings: lowering.warnings } : {};
    if (!options.previous)
      return { program: parsed, spans: read, units: whole, server, ...warnings };
    const spaced = new Map([...spacedNames(options.previous)].map((n) => [codeName(n), n]));
    if (spaced.size) parsed = mapNames(parsed, (name) => spaced.get(name) ?? name, keepGuessed);
    const ids = new Map<string, string>();
    const program = reconcile(options.previous, parsed, options.scene?.self, ids);
    const renamed = (map: TextSpans): TextSpans =>
      new Map([...map].map(([id, span]) => [ids.get(id) ?? id, span]));
    return { program, spans: renamed(read), units: renamed(whole), server, ...warnings };
  } catch (error) {
    if (error instanceof SyntaxProblem)
      return { problem: { message: error.message, from: error.from, to: error.to } };
    throw error;
  }
}

/**
 * Reads one typed expression, like a breakpoint's condition, using the names of `previous`: its
 * script variables read as `score` or `this.score`.
 */
export function parseExpressionText(
  text: string,
  options: ParseOptions = {},
): { expr: Expr; problem?: undefined } | { expr?: undefined; problem: TextProblem } {
  try {
    const lowering = new Lowering(options);
    return { expr: lowering.standalone(parseSyntaxExpression(text, true)) };
  } catch (error) {
    if (error instanceof SyntaxProblem)
      return { problem: { message: error.message, from: error.from, to: error.to } };
    throw error;
  }
}

let counter = 0;

interface Pattern {
  name: string;
  arity: number;
  expr: SExpr;
  /** The template without its `await`, so an awaited call still matches inside `await`. */
  bare?: boolean;
}

let patterns: Pattern[] | undefined;

// Each builtin prints from a template; printed with placeholder inputs, it's a pattern to match.
function builtinPatterns(): Pattern[] {
  if (patterns) return patterns;
  patterns = [];
  for (const [name, builtin] of Object.entries(builtins)) {
    const text = builtin.print((i) => `__arg${i}`);
    const expr = parseSyntaxExpression(text);
    patterns.push({ name, arity: builtin.params.length, expr });
    if (expr.kind === "await")
      patterns.push({ name, arity: builtin.params.length, expr: expr.operand, bare: true });
  }
  return patterns;
}

function match(pattern: SExpr, node: SExpr, bound: Map<number, SExpr>): boolean {
  if (pattern.kind === "ident" && pattern.name.startsWith("__arg")) {
    const index = Number(pattern.name.slice(5));
    const already = bound.get(index);
    if (already) return same(already, node);
    bound.set(index, node);
    return true;
  }
  if (pattern.kind !== node.kind) return false;
  const b: Record<string, unknown> = { ...node };
  for (const [key, value] of Object.entries(pattern)) {
    if (key === "from" || key === "to" || key === "nameFrom") continue;
    if (!matchValue(value, b[key], bound)) return false;
  }
  return true;
}

function matchValue(a: unknown, b: unknown, bound: Map<number, SExpr>): boolean {
  if (Array.isArray(a))
    return (
      Array.isArray(b) && a.length === b.length && a.every((x, i) => matchValue(x, b[i], bound))
    );
  if (a && typeof a === "object") {
    if (!b || typeof b !== "object") return false;
    if (isSExpr(a) && isSExpr(b)) return match(a, b, bound);
    const rb: Record<string, unknown> = { ...b };
    return Object.entries(a).every(
      ([k, v]) => k === "from" || k === "to" || matchValue(v, rb[k], bound),
    );
  }
  return a === b;
}

function isSExpr(value: object): value is SExpr {
  return "kind" in value && "from" in value;
}

function same(a: SExpr, b: SExpr) {
  return match(a, b, new Map());
}

type Scope = Map<string, Type | undefined>;
type Entry = readonly [string, Type | undefined];

/** What `this` is where code is being read. */
type Self = "script" | "class" | null;

class Lowering {
  private readonly id: () => string;
  private readonly scene?: SceneInfo;
  private records = new Map<string, RecordDecl>(BUILTIN_RECORDS.map((r) => [r.name, r]));
  private classNames = new Set<string>();
  private functions = new Map<string, FunctionDecl>();
  private globals = new Map<string, LetStmt>();
  private stores = new Set<string>();
  private scopes: Scope[] = [];
  private self: Self = null;
  private scriptName = "";
  private notes = new Map<object, string>();
  private readonly usedNodes: Set<string>;
  readonly spans: TextSpans = new Map();
  readonly units: TextSpans = new Map();
  private awaited = new Set<SExpr>();
  readonly warnings: TextWarning[] = [];
  private unawaited: { key: string; expr: SExpr }[] = [];
  private storages = new Map<string, string>();
  private asyncStack: boolean[] = [];

  constructor(
    private readonly options: ParseOptions,
    private readonly disabled: Span[] = [],
    private readonly text = "",
  ) {
    this.id = options.newId ?? (() => `t${++counter}`);
    this.scene = options.scene;
    for (const record of options.scene?.records ?? []) this.records.set(record.name, record);
    this.usedNodes = nodesIn(options.previous);
  }

  standalone(expr: SExpr): Expr {
    const program = this.options.previous;
    for (const r of program?.records ?? []) this.records.set(r.name, r);
    for (const c of program?.classes ?? []) this.classNames.add(c.name);
    for (const f of program?.functions ?? []) this.functions.set(f.name, f);
    for (const g of program?.globals ?? []) this.globals.set(g.name, g);
    for (const s of program?.stores ?? []) this.stores.add(s.name);
    this.self = "script";
    return this.expr(expr);
  }

  program(body: SStmt[]): Program {
    const program: Program = { records: [], globals: [], functions: [], scripts: [] };
    const classes: ClassDecl[] = [];
    const stores: StoreDecl[] = [];

    // Names first, so code can use what's declared below it.
    for (const stmt of body) {
      if (stmt.kind === "type")
        this.records.set(stmt.name, { id: "", name: stmt.name, fields: [] });
      if (stmt.kind === "class" && !stmt.decl.isDefault) this.classNames.add(stmt.decl.name);
      if (stmt.kind === "function")
        this.functions.set(stmt.decl.name, {
          id: "",
          name: stmt.decl.name,
          params: [],
          returns: types.void,
          body: [],
        });
      if (stmt.kind === "class" && stmt.decl.isDefault)
        for (const m of stmt.decl.members)
          if (m.kind === "method" && !isEventMethod(m))
            this.functions.set(m.name, {
              id: "",
              name: m.name,
              params: [],
              returns: types.void,
              body: [],
            });
      if (stmt.kind === "var" && isStore(stmt)) this.stores.add(stmt.name);
    }
    for (const stmt of body)
      if (stmt.kind === "type") {
        const record = this.record(stmt);
        this.records.set(record.name, record);
      }

    let pending: SStmt[] = [];
    const note = (target: { id: string }, at: Span, handler = false) => {
      this.noteFrom(this.about(pending, at, target.id, handler), target);
      pending = [];
    };
    let scriptClass: SClass | undefined;
    for (let i = 0; i < body.length; i++) {
      const stmt = body[i]!;
      switch (stmt.kind) {
        case "comment":
          pending.push(stmt);
          continue;
        case "import":
          if (!ownModule(stmt.module, this.options.scene))
            this.fail(
              `Blocks from \`${stmt.module}\` can't be changed in TypeScript yet: edit them in Blocks.`,
              stmt,
            );
          continue;
        case "type": {
          const record = this.records.get(stmt.name)!;
          record.id = this.id();
          this.place(record.id, stmt, stmt);
          program.records.push(record);
          note(record, stmt);
          continue;
        }
        case "var": {
          if (isStore(stmt)) {
            const previous = this.options.previous?.stores?.find((s) => s.name === stmt.name);
            const store = {
              id: this.id(),
              name: stmt.name,
              value: this.storeValue(stmt) ?? previous?.value ?? types.any,
            };
            stores.push(store);
            this.place(store.id, stmt, stmt);
            note(store, stmt);
            continue;
          }
          if (stmt.init?.kind === "call" && isIdent(stmt.init.callee, "currentNode")) {
            if (stmt.name !== "self")
              this.fail("Name it `self`: `const self = currentNode();`.", stmt);
            continue;
          }
          const global = this.letStmt(stmt, body, i);
          if (global.saved) i += 2;
          this.place(global.id, stmt, body[i]!);
          // An app's script prints a public variable as a plain `let`.
          if (this.options.previous?.globals.find((g) => g.name === global.name)?.public)
            global.public = true;
          this.globals.set(global.name, global);
          program.globals.push(global);
          note(global, stmt);
          continue;
        }
        case "function": {
          const fn = this.function(stmt.decl, pending, stmt);
          this.place(fn.id, stmt, stmt);
          pending = [];
          program.functions.push(fn);
          this.functions.set(fn.name, fn);
          continue;
        }
        case "class": {
          if (stmt.decl.isDefault) {
            if (scriptClass) this.fail("A script is one class.", stmt);
            scriptClass = stmt.decl;
            this.setAside("top", pending);
            pending = [];
            continue;
          }
          const decl = this.classDecl(stmt.decl);
          classes.push(decl);
          this.place(decl.id, stmt, stmt);
          note(decl, stmt);
          continue;
        }
        case "expr": {
          const disabled = this.isDisabled(stmt);
          const script = this.topScript(stmt);
          if (disabled) script.disabled = true;
          program.scripts.push(script);
          this.place(script.id, stmt, stmt);
          note(script, stmt, true);
          continue;
        }
        default:
          this.fail(
            "Put this inside an event, like `onStart(async () => { … })`, or a function.",
            stmt,
          );
      }
    }
    this.setAside("bottom", pending);
    if (scriptClass) this.scriptClass(scriptClass, program);
    if (classes.length) program.classes = classes;
    if (stores.length) program.stores = stores;
    return this.withNotes(program);
  }

  private place(id: string, { from }: Span, { to }: Span) {
    this.units.set(id, { from, to });
    if (!this.spans.has(id)) this.spans.set(id, { from, to });
  }

  private withNotes(program: Program): Program {
    const notes: Record<string, string> = {};
    const visit = (value: unknown) => {
      if (!value || typeof value !== "object") return;
      if (Array.isArray(value)) return value.forEach(visit);
      const text = this.notes.get(value);
      const id = "id" in value && typeof value.id === "string" ? value.id : undefined;
      if (text !== undefined && id) notes[id] = text;
      for (const child of Object.values(value)) visit(child);
    };
    visit(program);
    if (Object.keys(notes).length) program.notes = notes;
    if (Object.keys(this.aside).length) program.comments = this.aside;
    return program;
  }

  private readonly aside: Record<string, string> = {};

  /** Keeps comments that aren't about a block, by where they are. */
  private setAside(place: string, comments: SStmt[]) {
    const lines = comments.flatMap((c) => (c.kind === "comment" ? [c.text] : []));
    if (lines.length) this.aside[place] = lines.join("\n");
  }

  /**
   * The comments right above a declaration, which are about it. An event or a function takes only
   * `/* … *\/`, so code commented out above one isn't its description. The rest are set aside.
   */
  private about(comments: SStmt[], at: Span, id: string, handler: boolean): SStmt[] {
    let first = comments.length;
    for (let next = at.from; first > 0; first--) {
      const comment = comments[first - 1]!;
      if (comment.kind !== "comment" || (handler && !comment.block)) break;
      if (/\n[^\S\n]*\n/.test(this.text.slice(comment.to, next))) break;
      next = comment.from;
    }
    this.setAside(id, comments.slice(0, first));
    return comments.slice(first);
  }

  private fail(message: string, at: { from: number; to: number }): never {
    throw new SyntaxProblem(message, at.from, at.to);
  }

  private record(stmt: SStmt & { kind: "type" }): RecordDecl {
    const seen = new Set<string>();
    const fields = stmt.fields.map((f) => {
      if (seen.has(f.name))
        this.fail(`\`${stmt.name}\` already has a field called \`${f.name}\`.`, {
          from: f.from,
          to: f.from + f.name.length,
        });
      seen.add(f.name);
      return { name: f.name, type: this.type(f.type) };
    });
    return { id: "", name: stmt.name, fields };
  }

  private storeValue({ type }: SStmt & { kind: "var" }): Type | undefined {
    if (type?.kind !== "name" || type.name !== STORE_TYPE || type.args.length !== 1)
      return undefined;
    return this.type(type.args[0]!);
  }

  type(node: TypeNode): Type {
    switch (node.kind) {
      case "array":
        return types.list(this.type(node.element));
      case "union":
        return unionOf(node.options.map((o) => this.type(o)));
      case "name": {
        const { name, args } = node;
        if (name === "Array" && args.length === 1) return types.list(this.type(args[0]!));
        if (args.length) this.fail(`Sprocket doesn't support \`${name}<…>\` here.`, node);
        switch (name) {
          case "number":
            return types.number;
          case "string":
            return types.text;
          case "boolean":
            return types.boolean;
          case "void":
          case "undefined":
            return types.void;
          case "any":
          case "unknown":
            return types.any;
          case "Color":
            return types.color;
          case ASSET_TYPES.image:
            return types.image;
          case ASSET_TYPES.font:
            return types.font;
          case ASSET_TYPES.sound:
            return types.sound;
          case ASSET_TYPES.scene:
            return types.scene;
        }
        if (this.records.has(name)) return types.record(name);
        if (/^[a-z]/.test(name))
          this.fail(`Sprocket doesn't know a type called \`${name}\`.`, node);
        return types.instance(this.classNames.has(name) ? name : sceneFromCode(this.scene, name));
      }
    }
  }

  private returnType(node: TypeNode | undefined): Type {
    if (!node) return types.void;
    if (node.kind === "name" && node.name === "Promise" && node.args.length === 1)
      return this.type(node.args[0]!);
    return this.type(node);
  }

  private params(params: SParam[]): Param[] {
    let optional = false;
    return params.map((p) => {
      if (!p.type) this.fail(`Give \`${p.name}\` a type, like \`${p.name}: number\`.`, p);
      const param: Param = { name: p.name, type: this.type(p.type) };
      if (p.default) {
        optional = true;
        param.default = this.defaultValue(p.default);
      } else if (optional) this.fail("Optional inputs go after the required ones.", p);
      return param;
    });
  }

  private defaultValue(expr: SExpr): DefaultValue {
    if (expr.kind === "num" || expr.kind === "str" || expr.kind === "bool") return expr.value;
    if (expr.kind === "unary" && expr.op === "-" && expr.operand.kind === "num")
      return -expr.operand.value;
    this.fail("A default is a number, text, `true` or `false`.", expr);
  }

  private scoped<T>(entries: Entry[], body: () => T): T {
    this.scopes.push(new Map(entries));
    try {
      return body();
    } finally {
      this.scopes.pop();
    }
  }

  private declare(name: string, type: Type | undefined) {
    this.scopes.at(-1)?.set(name, type);
  }

  private isLocal(name: string) {
    return this.scopes.some((s) => s.has(name));
  }

  /** What text says about a value's type, enough to name record literals inside it. */
  private staticType(expr: SExpr): Type | undefined {
    switch (expr.kind) {
      case "ident": {
        for (let i = this.scopes.length - 1; i >= 0; i--)
          if (this.scopes[i]!.has(expr.name)) return this.scopes[i]!.get(expr.name);
        const global = this.globals.get(expr.name);
        return global && (global.type ?? literalType(global.value));
      }
      case "member": {
        if (this.ownField(expr.object, expr.name)) {
          const global = this.globals.get(expr.name);
          return global && (global.type ?? literalType(global.value));
        }
        const copy = this.copyPart(expr.object, expr.name);
        if (copy) return copy.type;
        const target = this.staticType(expr.object);
        if (target?.kind !== "record") return undefined;
        return this.records.get(target.name)?.fields.find((f) => f.name === expr.name)?.type;
      }
      case "index": {
        const target = this.staticType(expr.object);
        return target?.kind === "list" ? target.element : undefined;
      }
      case "call":
        if (expr.callee.kind === "ident") return this.functions.get(expr.callee.name)?.returns;
        return undefined;
      case "binary":
        return expr.op === "||" || expr.op === "&&"
          ? (this.staticType(expr.left) ?? this.staticType(expr.right))
          : undefined;
      default:
        return undefined;
    }
  }

  /** `answer.label` or `answer.position.x`: a property of a copy, by its path. */
  private copyPart(
    object: SExpr,
    name: string,
  ): { of: SExpr; name: string; type: Type } | undefined {
    const path = [name];
    let at = object;
    for (; at.kind === "member"; at = at.object) path.unshift(at.name);
    if (at.kind !== "ident" || !this.isVariable(at.name)) return undefined;
    const from = this.staticType(at);
    if (from?.kind !== "instance" || this.classNames.has(from.name)) return undefined;
    const full = path.join(".");
    const type = copyNamed(this.scene, from.name)?.info.props[full];
    return type && { of: at, name: full, type };
  }

  private isVariable(name: string) {
    return this.isLocal(name) || this.globals.has(name) || this.stores.has(name);
  }

  private isNode(name: string) {
    const known = this.scene?.nodes[name] ?? this.scene?.hidden?.[name];
    return !this.isVariable(name) && (!!known || this.usedNodes.has(name));
  }

  /** `above` are the comments over it: a `/** … *\/` one is its description, the first line of its body. */
  private function(decl: SFunction, comments: SStmt[], at: Span): FunctionDecl {
    const params = this.params(decl.params);
    const body = this.inFunction(decl.async, () =>
      this.scoped(
        params.map((p) => [p.name, p.type] as const),
        () => this.body(decl.body),
      ),
    );
    const id = this.id();
    const above = this.about(comments, at, id, true);
    const docAt = above.findLastIndex((c) => c.kind === "comment" && c.doc);
    const fn: FunctionDecl = {
      id,
      name: decl.name,
      params,
      returns: this.returnType(decl.returns),
      body,
    };
    const doc = above[docAt];
    if (doc?.kind === "comment") {
      const description: Stmt = {
        kind: "comment",
        id: this.id(),
        text: doc.text,
      };
      this.noteFrom(above.slice(0, docAt), description);
      body.unshift(description);
    }
    this.noteFrom(above.slice(docAt + 1), fn);
    return fn;
  }

  private classDecl(decl: SClass): ClassDecl {
    const outer = this.self;
    this.self = "class";
    try {
      const members = decl.members.map((m): ClassMember => {
        if (m.decorators.length)
          this.fail("Sprocket only puts decorators on a script's events.", m);
        const access: Access = m.access ?? "public";
        let member: ClassMember;
        if (m.kind === "field") {
          const value = m.init ? this.expr(m.init, m.type && this.type(m.type)) : undefined;
          const type = m.type ? this.type(m.type) : value && literalType(value);
          if (!type) this.fail(`Give \`${m.name}\` a type, like \`${m.name}: number\`.`, m);
          member = {
            kind: "field",
            id: this.id(),
            name: m.name,
            type,
            ...(value && { value }),
            access,
            static: m.static,
            ...(m.readonly && { readonly: true }),
          };
        } else if (m.kind === "constructor") {
          const params = this.params(m.fn!.params);
          const body = this.inFunction(false, () =>
            this.scoped(
              params.map((p) => [p.name, p.type] as const),
              () => this.body(m.fn!.body),
            ),
          );
          member = { kind: "constructor", id: this.id(), params, body };
        } else {
          member = {
            kind: "method",
            ...this.function(m.fn!, m.comments, m),
            access,
            static: m.static,
            ...(m.abstract && { abstract: true }),
          };
        }
        this.place(member.id, m, m);
        if (member.kind !== "method")
          this.noteFrom(
            this.about(m.comments, m, member.id, member.kind === "constructor"),
            member,
          );
        return member;
      });
      const id = this.id();
      this.setAside(`end:${id}`, decl.trailing);
      return {
        id,
        name: decl.name,
        ...(decl.extends && { extends: decl.extends }),
        ...(decl.abstract && { abstract: true }),
        members,
      };
    } finally {
      this.self = outer;
    }
  }

  private noteFrom(comments: SStmt[], target: object) {
    const lines = comments.flatMap((c) => (c.kind === "comment" ? [c.text] : []));
    if (lines.length) this.notes.set(target, lines.join("\n"));
  }

  private scriptClass(decl: SClass, program: Program) {
    this.setAside("end", decl.trailing);
    this.self = "script";
    this.scriptName = decl.name;
    const modified = decl.members.find((m) => m.readonly || m.abstract);
    if (modified)
      this.fail(
        modified.readonly
          ? "A script's variables can't be `readonly` yet."
          : "A script's functions can't be `abstract`.",
        modified,
      );
    for (const m of decl.members)
      if (m.kind === "field") {
        if (this.scene?.singleton && !m.static)
          this.fail("A script file's variables are `static`, since there's only one of it.", m);
        const global: LetStmt = {
          kind: "let",
          id: this.id(),
          name: m.name,
          ...(m.type && { type: this.type(m.type) }),
          value: { kind: "hole", id: this.id() },
          ...(m.access === "public" && { public: true }),
          ...(m.static && !this.scene?.singleton && { static: true }),
        };
        this.globals.set(m.name, global);
        program.globals.push(global);
        this.place(global.id, m, m);
        this.noteFrom(this.about(m.comments, m, global.id, false), global);
      }
    for (const g of program.globals) {
      const m = decl.members.find((x) => x.kind === "field" && x.name === g.name)!;
      if (m.init) g.value = this.expr(m.init, g.type);
    }
    for (const m of decl.members) {
      if (m.kind === "field") continue;
      if (m.static)
        this.fail(
          "A script's functions can't be `static`, because each one runs for its node. Take `static` out.",
          m,
        );
      if (m.kind === "constructor") {
        this.scriptConstructor(m);
        continue;
      }
      if (isEventMethod(m)) {
        const disabled = this.isDisabled(m);
        const script = this.eventMethod(m);
        if (disabled) script.disabled = true;
        program.scripts.push(script);
        this.place(script.id, m, m);
        this.noteFrom(this.about(m.comments, m, script.id, true), script);
        continue;
      }
      if (m.decorators.length) this.fail("Sprocket only reads `@on(…)` and `@onKey(…)` here.", m);
      const fn = this.function(m.fn!, m.comments, m);
      this.place(fn.id, m, m);
      program.functions.push(fn);
    }
    this.self = null;
  }

  private scriptConstructor(m: SMember) {
    const body = m.fn!.body.filter((s) => s.kind !== "comment");
    if (m.fn!.params.length) this.fail("A script's constructor takes no inputs.", m);
    for (let i = 0; i < body.length; i++) {
      const stmt = body[i]!;
      if (stmt.kind === "expr" && stmt.expr.kind === "call" && stmt.expr.callee.kind === "super")
        continue;
      const saved = this.savedLoad(body, i);
      if (saved) {
        const global = this.globals.get(saved);
        if (!global) this.fail(`There's no script variable called \`${saved}\` to load.`, stmt);
        global.saved = true;
        const storage = this.storages.get(saved);
        if (storage) global.storage = storage;
        i++;
        continue;
      }
      this.fail("A script's constructor only loads saved variables: put this in `start()`.", stmt);
    }
  }

  private eventMethod(m: SMember): Script {
    const fn = m.fn!;
    let event: ScriptEvent;
    const decorator = m.decorators[0];
    if (m.decorators.length > 1) this.fail("One event per method.", m.decorators[1]!);
    if (decorator) {
      const filtered = decorator.kind === "call" && isIdent(decorator.callee, "on");
      if (
        decorator.kind !== "call" ||
        decorator.args.length < 1 ||
        decorator.args.length > (filtered ? 2 : 1)
      )
        this.fail('Write the event as `@on(Node.signal)` or `@onKey("Space")`.', decorator);
      const [arg, filter] = decorator.args;
      const up = isIdent(decorator.callee, "onKeyUp");
      if (up || isIdent(decorator.callee, "onKey")) {
        if (arg!.kind !== "str") this.fail('The key goes in quotes, like `@onKey("Space")`.', arg!);
        event = { kind: "key", key: arg!.value, ...(up && { up }) };
      } else if (isIdent(decorator.callee, "on")) {
        event = this.signalEvent(arg!, fn.params, filter);
      } else this.fail("Sprocket only reads `@on(…)` and `@onKey(…)` here.", decorator);
    } else if (/^startAsClone\d*$/.test(m.name)) event = { kind: "cloned" };
    else if (/^start\d*$/.test(m.name)) event = { kind: "started" };
    else event = { kind: "frame" };
    const params =
      event.kind === "signal" ? event.params : event.kind === "frame" ? FRAME_PARAMS : [];
    if (event.kind !== "signal") this.expectParams(fn.params, params, m);
    const body = this.inFunction(fn.async, () =>
      this.scoped(
        params.map((p) => [p.name, p.type] as const),
        () => this.body(fn.body),
      ),
    );
    return { id: this.id(), event, body };
  }

  private expectParams(given: SParam[], wanted: Param[], at: { from: number; to: number }) {
    if (given.length !== wanted.length || given.some((p, i) => p.name !== wanted[i]!.name))
      this.fail(
        wanted.length
          ? `This event's inputs are (${wanted.map((p) => `${p.name}: number`).join(", ")}).`
          : "This event takes no inputs.",
        at,
      );
  }

  private signalEvent(target: SExpr, params: SParam[], filter?: SExpr): ScriptEvent {
    if (filter && filter.kind !== "str")
      this.fail(
        'What it waits for goes in quotes, like `@on(Hero.animationEvent, "footstep")`.',
        filter,
      );
    if (
      target.kind === "member" &&
      isIdent(target.object, "subscenes") &&
      target.name === "started"
    ) {
      if (params.length) this.fail("This event takes no inputs.", target);
      return { kind: "subsceneStarted" };
    }
    if (target.kind !== "member" || target.object.kind !== "ident")
      this.fail("Write the signal as `Node.signal`, like `Start.pressed`.", target);
    const { object } = target;
    // `(answer: Answer)` after `Answer.pressed`: any copy of the prefab, handed over.
    const isCopy = (p: SParam, i: number) =>
      i === 0 && p.type?.kind === "name" && !p.type.args.length && p.type.name === object.name;
    const event: ScriptEvent = {
      kind: "signal",
      node: object.name,
      signal: target.name,
      params: params.map((p, i) => {
        if (!p.type) this.fail(`Give \`${p.name}\` a type.`, p);
        const type = isCopy(p, i)
          ? types.instance(sceneFromCode(this.scene, object.name))
          : this.type(p.type);
        return { name: p.name, type };
      }),
      ...(filter?.kind === "str" && { filter: filter.value }),
    };
    return fromCopies(event) ? { ...event, node: this.sceneName(object) } : event;
  }

  private topScript(stmt: SStmt & { kind: "expr" }): Script {
    const call = stmt.expr;
    const outside = "Put this inside an event, like `onStart(async () => { … })`, or a function.";
    if (call.kind !== "call") this.fail(outside, stmt);
    const handler = call.args.at(-1);
    let event: ScriptEvent;
    const { callee } = call;
    if (isIdent(callee, "onStart") && call.args.length === 1) event = { kind: "started" };
    else if (isIdent(callee, "onClone") && call.args.length === 1) event = { kind: "cloned" };
    else if (isIdent(callee, "onFrame") && call.args.length === 1) event = { kind: "frame" };
    else if ((isIdent(callee, "onKey") || isIdent(callee, "onKeyUp")) && call.args.length === 2) {
      const key = call.args[0]!;
      if (key.kind !== "str") this.fail('The key goes in quotes, like `onKey("Space", …)`.', key);
      event = { kind: "key", key: key.value, ...(isIdent(callee, "onKeyUp") && { up: true }) };
    } else if (
      callee.kind === "member" &&
      callee.name === "listen" &&
      (call.args.length === 1 || call.args.length === 2)
    ) {
      if (handler?.kind !== "arrow") this.fail(outside, stmt);
      event = this.signalEvent(
        callee.object,
        handler.params,
        call.args.length === 2 ? call.args[0] : undefined,
      );
    } else this.fail(outside, stmt);
    if (handler?.kind !== "arrow" || !Array.isArray(handler.body))
      this.fail("The event's code goes in an arrow function: `() => { … }`.", handler ?? stmt);
    const stmts = handler.body;
    const params =
      event.kind === "signal" ? event.params : event.kind === "frame" ? FRAME_PARAMS : [];
    if (event.kind !== "signal") this.expectParams(handler.params, params, handler);
    const body = this.inFunction(handler.async, () =>
      this.scoped(
        params.map((p) => [p.name, p.type] as const),
        () => this.body(stmts),
      ),
    );
    return { id: this.id(), event, body };
  }

  // `const savedX = JSON.parse(localStorage.getItem("$saved:…") ?? "null");` and the `if` after it.
  private savedLoad(body: SStmt[], i: number): string | undefined {
    const stmt = body[i]!;
    if (stmt.kind !== "var" || !stmt.init) return undefined;
    const key = savedKeyOf(stmt.init);
    if (key === undefined) return undefined;
    const next = body[i + 1];
    if (next?.kind !== "if" || next.otherwise)
      this.fail("A saved variable loads with an `if` that checks its kind.", stmt);
    const name = key.split(".").pop()!;
    const storage = storageOf(stmt.init);
    if (storage) this.storages.set(name, storage);
    return name;
  }

  private letStmt(stmt: SStmt & { kind: "var" }, body: SStmt[], i: number): LetStmt {
    const type = stmt.type && this.type(stmt.type);
    const value: Expr = stmt.init ? this.expr(stmt.init, type) : { kind: "hole", id: this.id() };
    const let_: LetStmt = {
      kind: "let",
      id: this.id(),
      name: stmt.name,
      ...(type && { type }),
      value,
    };
    const next =
      body[i + 1] && body[i + 1]!.kind === "var" ? this.savedLoad(body, i + 1) : undefined;
    if (next !== undefined) {
      if (next !== stmt.name)
        this.fail(`This loads \`${next}\`, but it follows \`${stmt.name}\`.`, body[i + 1]!);
      let_.saved = true;
      const storage = this.storages.get(next);
      if (storage) let_.storage = storage;
    }
    return let_;
  }

  private body(stmts: SStmt[]): Stmt[] {
    return this.scoped([], () => {
      const out: Stmt[] = [];
      for (let i = 0; i < stmts.length; i++) {
        const stmt = stmts[i]!;
        if (stmt.kind === "comment") {
          const lines = [stmt.text];
          for (
            let next = stmts[i + 1];
            next?.kind === "comment" && !next.doc;
            next = stmts[i + 1]
          ) {
            lines.push(next.text);
            i++;
          }
          const id = this.id();
          this.place(id, stmt, stmts[i]!);
          out.push({ kind: "comment", id, text: lines.join("\n") });
          continue;
        }
        if (stmt.kind === "var") {
          const let_ = this.letStmt(stmt, stmts, i);
          if (let_.saved) i += 2;
          this.place(let_.id, stmt, stmts[i]!);
          const disabled = this.isDisabled(stmt);
          if (!disabled) this.declare(let_.name, let_.type ?? literalType(let_.value));
          out.push(disabled ? { ...let_, disabled } : let_);
          continue;
        }
        if (stmt.kind === "expr" && savedSave(stmt.expr) !== undefined) {
          const saves = out.at(-1) && this.units.get(out.at(-1)!.id);
          if (saves) saves.to = stmt.to;
          continue;
        }
        const lowered = this.stmt(stmt);
        if (!lowered) continue;
        this.place(lowered.id, stmt, stmt);
        out.push(lowered);
        // No block fits under one that ends the script, so the canvas couldn't show it.
        const after = stmts.slice(i + 1);
        if (ends(lowered) && after.every((s) => s.kind === "comment")) {
          this.setAside(`after:${lowered.id}`, after);
          break;
        }
        if (ends(lowered) && stmts[i + 1])
          this.fail("This never runs: the code above it never gets here.", stmts[i + 1]!);
      }
      return out;
    });
  }

  /** A call to a function that waits needs `await`, as in TypeScript. */
  checkAwaits(program: Program) {
    if (!this.unawaited.length) return;
    const waits = check(program, this.scene).asyncFunctions;
    const missing = this.unawaited.find((u) => waits.has(u.key));
    if (missing) this.fail(missingAwait(missing.expr), missing.expr);
  }

  private inFunction<T>(isAsync: boolean, lower: () => T): T {
    this.asyncStack.push(isAsync);
    try {
      return lower();
    } finally {
      this.asyncStack.pop();
    }
  }

  private noteAwait(expr: SExpr) {
    if (expr.kind !== "await") return;
    if (this.asyncStack.length && !this.asyncStack.at(-1))
      this.fail("`await` only works inside an `async` function: add `async` before it.", expr);
    this.awaited.add(expr.operand);
  }

  /** Each disabled block's lines are one statement, after its note: the first one read there. */
  private isDisabled(stmt: Span): boolean {
    const span = this.disabled.find(
      (s) => stmt.from >= s.from && stmt.to <= s.to && !this.usedSpans.has(s),
    );
    if (span) this.usedSpans.add(span);
    return !!span;
  }

  private readonly usedSpans = new Set<Span>();

  private stmt(stmt: SStmt): Stmt | undefined {
    const disabled = this.isDisabled(stmt);
    const out = this.lowerStmt(stmt);
    if (out && disabled) out.disabled = true;
    if (out) this.spans.set(out.id, { from: stmt.from, to: stmt.to });
    return out;
  }

  private lowerStmt(stmt: SStmt): Stmt | undefined {
    const id = this.id();
    switch (stmt.kind) {
      case "if": {
        const condition = this.expr(stmt.condition, types.boolean);
        const thenBody = this.body(stmt.then);
        let elseBody: Stmt[] = [];
        if (stmt.otherwise) {
          elseBody = this.body(stmt.otherwise);
          // A comment printed just above `} else if` is that `if`'s note.
          if (stmt.elseIf) {
            const last = thenBody.at(-1);
            if (last?.kind === "comment") {
              thenBody.pop();
              this.notes.set(elseBody[0]!, last.text);
            }
          }
        }
        return { kind: "if", id, condition, thenBody, elseBody };
      }
      case "while": {
        const body = stmt.body;
        const last = body.at(-1);
        if (isTrue(stmt.condition) && last?.kind === "expr" && isNextFrame(last.expr))
          return { kind: "forever", id, body: this.body(this.foreverBody(body.slice(0, -1))) };
        return {
          kind: "while",
          id,
          condition: this.expr(stmt.condition, types.boolean),
          body: this.body(body),
        };
      }
      case "for": {
        const { counter, mode, from, to } = this.counting(stmt);
        const unused =
          mode === "until" && from.kind === "num" && !from.value && !mentions(stmt.body, counter);
        if (unused)
          return {
            kind: "repeat",
            id,
            times: this.expr(to, types.number),
            body: this.body(stmt.body),
          };
        return {
          kind: "count",
          id,
          item: counter,
          mode,
          from: this.expr(from, types.number),
          to: this.expr(to, types.number),
          body: this.scoped([[counter, types.number]], () => this.body(stmt.body)),
        };
      }
      case "break":
      case "continue":
        return { kind: stmt.kind, id };
      case "forOf": {
        const list = this.expr(stmt.iterable);
        const listType = this.staticType(stmt.iterable);
        const item = listType?.kind === "list" ? listType.element : undefined;
        const body = this.scoped([[stmt.name, item]], () => this.body(stmt.body));
        return { kind: "forEach", id, item: stmt.name, list, body };
      }
      case "return":
        return { kind: "return", id, ...(stmt.value && { value: this.expr(stmt.value) }) };
      case "expr":
        return this.exprStmt(stmt.expr, id);
      case "function":
        this.fail("Declare functions at the top of the script.", stmt);
      // falls through
      default:
        this.fail("Sprocket can't read this here.", stmt);
    }
  }

  /** `continue` skips the `await nextFrame()` that ends a "forever", so it comes with one. */
  private foreverBody(stmts: SStmt[]): SStmt[] {
    const out: SStmt[] = [];
    for (const stmt of stmts) {
      if (stmt.kind === "continue") {
        const before = out.at(-1);
        if (before?.kind !== "expr" || !isNextFrame(before.expr))
          this.fail(
            "Put `await nextFrame();` before `continue` here, or this loop never pauses.",
            stmt,
          );
        this.noteAwait(before.expr);
        out[out.length - 1] = { ...stmt, from: before.from };
      } else if (stmt.kind === "if")
        out.push({
          ...stmt,
          // oxlint-disable-next-line unicorn/no-thenable -- `then` is the tree's branch field, never awaited
          then: this.foreverBody(stmt.then),
          ...(stmt.otherwise && { otherwise: this.foreverBody(stmt.otherwise) }),
        });
      else out.push(stmt);
    }
    return out;
  }

  private counting(stmt: SStmt & { kind: "for" }) {
    const { init, test, update } = stmt;
    const shape =
      "Sprocket's counting loops are `for (let i = 0; i < 10; i++)`, `i <= 10`, and `for (let i = 10; i >= 0; i--)`.";
    if (init?.kind !== "var" || !init.init) this.fail(shape, init ?? stmt);
    const counter = init.name;
    const modes: Record<string, CountMode> = { "<": "until", "<=": "to", ">=": "down" };
    const mode = test?.kind === "binary" ? modes[test.op] : undefined;
    if (test?.kind !== "binary" || !mode || !isIdent(test.left, counter))
      this.fail(shape, test ?? stmt);
    const sign = mode === "down" ? "-" : "+";
    const counts =
      (update?.kind === "update" && update.op === sign + sign && isIdent(update.target, counter)) ||
      (update?.kind === "assign" &&
        update.op === `${sign}=` &&
        isIdent(update.target, counter) &&
        update.value.kind === "num" &&
        update.value.value === 1);
    if (!counts) this.fail(shape, update ?? stmt);
    return { counter, mode, from: init.init, to: test.right };
  }

  private exprStmt(expr: SExpr, id: string): Stmt {
    this.noteAwait(expr);
    const builtin = this.builtin(expr);
    if (builtin) return { kind: "expr", id, expr: builtin };
    const inner = expr.kind === "await" ? expr.operand : expr;

    if (expr.kind === "assign" || expr.kind === "update") return this.assignment(expr, id);

    if (inner.kind === "call") {
      const { callee, args } = inner;
      if (this.self === "script" && callee.kind === "member" && callee.name === "listen") {
        const target = callee.object;
        const event =
          target.kind === "member" && target.object.kind === "ident"
            ? `${target.object.name}.${target.name}`
            : "Node.signal";
        const method = `on${identifierOf(event)}`;
        this.fail(
          `In a class, write this as a method: \`@on(${event}) private ${method}() { … }\`.`,
          inner,
        );
      }
      if (callee.kind === "super")
        return { kind: "super", id, args: args.map((a) => this.expr(a)) };
      if (isIdent(callee, "tween") && !this.isVariable("tween"))
        return this.tween(inner, id, expr.kind === "await");
      if (isIdent(callee, "spawn") && !this.isVariable("spawn")) {
        return this.spawn(inner, id);
      }
      if (
        callee.kind === "ident" &&
        ["loadScene", "openPage", "changeScene"].includes(callee.name) &&
        !this.isVariable(callee.name)
      ) {
        if (args.length < 1 || args.length > 2) this.fail("Name one scene to go to.", inner);
        const [to, options] = args;
        const transition = options ? this.transitionOption(options) : {};
        if (to!.kind === "str") return { kind: "changeScene", id, scene: to!.value, ...transition };
        return {
          kind: "changeScene",
          id,
          scene: "",
          to: this.expr(to!, types.text),
          ...transition,
        };
      }
      if (callee.kind === "member") {
        const { object, name } = callee;
        if (isIdent(object, "subscenes") && !this.isVariable("subscenes")) {
          if ((name === "next" || name === "restart") && !args.length)
            return { kind: "subscene", id, action: name };
          if (name === "switchTo" && (args.length === 1 || args.length === 2))
            return {
              kind: "switchSubscene",
              id,
              to: this.expr(args[0]!),
              ...(args[1] ? this.transitionOption(args[1]) : {}),
            };
          this.fail("Sprocket can't read this `subscenes` call.", inner);
        }
        const selfNode = this.selfNode(object);
        if (selfNode && !args.length && name === "clone") return { kind: "clone", id };
        if (selfNode && !args.length && name === "remove") return { kind: "deleteClone", id };
        if (object.kind === "member" && object.name === "audio" && this.selfNode(object.object)) {
          if ((name === "play" || name === "playUntilDone") && args.length === 1) {
            // Without `await` it starts the sound and goes on, which is what `play` does.
            const wait = name === "playUntilDone" && expr.kind === "await";
            if (name === "playUntilDone" && !wait) this.warnNotAwaited(expr);
            return { kind: "playSound", id, sound: this.expr(args[0]!, types.text), wait };
          }
          if (name === "stop" && args.length === 1)
            return { kind: "stopSound", id, sound: this.expr(args[0]!, types.text) };
          this.fail(
            "Sounds play with `audio.play(name)` or `await audio.playUntilDone(name)`, and stop with `audio.stop(name)`.",
            inner,
          );
        }
        const node =
          selfNode ??
          (object.kind === "ident" && this.isNode(object.name) ? object.name : undefined);
        const takes = node ? this.nodeInfo(node)?.methodParams?.[name] : undefined;
        if (node && takes && args.length && !this.isMethodOfScript(object, name))
          return {
            kind: "nodeCall",
            id,
            node,
            name,
            args: args.map((a, i) => this.expr(a, takes[i]?.type)),
          };
        if (node && !args.length && !this.isMethodOfScript(object, name))
          return name === "clone"
            ? { kind: "clone", id, node }
            : { kind: "nodeCall", id, node, name };
      }
    }
    return { kind: "expr", id, expr: this.expr(expr) };
  }

  private warnNotAwaited(expr: SExpr) {
    const canWait = !!this.asyncStack.at(-1);
    this.warnings.push({
      from: expr.from,
      to: expr.to,
      message: canWait
        ? "This doesn't wait for the sound to end. Add `await` before it, or use `play`."
        : "This doesn't wait for the sound to end. Add `await` before it and `async` before the method's name, or use `play`.",
      ...(canWait && { fix: { label: "Add await", insert: "await " } }),
    });
  }

  private isMethodOfScript(object: SExpr, name: string) {
    return object.kind === "this" && this.self === "script" && this.functions.has(name);
  }

  private assignment(expr: SExpr & { kind: "assign" | "update" }, id: string): Stmt {
    const target = expr.target;
    let value: SExpr;
    if (expr.kind === "update") {
      const one: SExpr = { kind: "num", value: 1, from: expr.from, to: expr.to };
      value = {
        kind: "binary",
        op: expr.op === "++" ? "+" : "-",
        left: target,
        right: one,
        from: expr.from,
        to: expr.to,
      };
    } else if (expr.op === "=") value = expr.value;
    else
      value = {
        kind: "binary",
        op: expr.op.slice(0, -1),
        left: target,
        right: expr.value,
        from: expr.from,
        to: expr.to,
      };

    if (target.kind === "ident") {
      if (!this.isVariable(target.name) && this.classNames.has(target.name))
        this.fail(`\`${target.name}\` is a class.`, target);
      return {
        kind: "set",
        id,
        name: target.name,
        value: this.expr(value, this.variableType(target.name)),
      };
    }
    if (target.kind === "index")
      return {
        kind: "setIndex",
        id,
        target: this.expr(target.object),
        index: this.expr(target.index, types.number),
        value: this.expr(value),
      };
    if (target.kind === "member") {
      const { object, name } = target;
      const part = this.propPart(object, name);
      if (part)
        return {
          kind: "setProp",
          id,
          node: part.node,
          name: part.name,
          value: this.expr(value, this.propType(part.node, part.name)),
        };
      const copy = this.copyPart(object, name);
      if (copy)
        return {
          kind: "setField",
          id,
          target: this.expr(copy.of),
          name: copy.name,
          value: this.expr(value, copy.type),
        };
      if (this.ownField(object, name))
        return { kind: "set", id, name, value: this.expr(value, this.variableType(name)) };
      const node =
        this.selfNode(object) ??
        (object.kind === "ident" && this.isNode(object.name) ? object.name : undefined);
      if (node)
        return {
          kind: "setProp",
          id,
          node,
          name,
          value: this.expr(value, this.propType(node, name)),
        };
      if (
        object.kind === "ident" &&
        !this.isVariable(object.name) &&
        this.classNames.has(object.name)
      )
        return { kind: "setStatic", id, className: object.name, name, value: this.expr(value) };
      return { kind: "setField", id, target: this.expr(object), name, value: this.expr(value) };
    }
    this.fail("You can only set a variable, a field or an item.", target);
  }

  private variableType(name: string): Type | undefined {
    if (this.isLocal(name)) return undefined;
    return this.globals.get(name)?.type;
  }

  private propType(node: string, name: string): Type | undefined {
    return this.nodeInfo(node)?.props[name];
  }

  private nodeInfo(node: string) {
    return this.scene?.nodes[node === SELF ? (this.scene.self ?? "") : node];
  }

  /** `self` in an app's script, or `this` in a game's script class: the script's own node. */
  private selfNode(expr: SExpr): string | undefined {
    if (expr.kind === "this" && this.self === "script") return SELF;
    if (
      expr.kind === "ident" &&
      expr.name === "self" &&
      !this.isVariable("self") &&
      this.self !== "class"
    )
      return SELF;
    return undefined;
  }

  private nodeRef(expr: SExpr): string {
    const self = this.selfNode(expr);
    if (self) return self;
    if (expr.kind === "ident") return expr.name;
    this.fail("Name a node here, like `Player`.", expr);
  }

  private sceneName(expr: SExpr): string {
    if (expr.kind === "str") return expr.value;
    if (expr.kind !== "ident") this.fail("Name a scene here.", expr);
    const scenes = [...(this.scene?.prefabs ?? []), ...(this.scene?.scenes ?? [])];
    const type = sceneFromCode(this.scene, expr.name);
    return scenes.find((s) => identifierOf(s) === type) ?? type;
  }

  private spawn(call: SExpr & { kind: "call" }, id: string): Stmt {
    const last = call.args.at(-1);
    const values = last?.kind === "object" ? last : undefined;
    const [from, ...at] = values ? call.args.slice(0, -1) : call.args;
    if (!from || at.length < 1 || at.length > 2)
      this.fail(
        "`spawn` takes a scene, then x and y or the node to put it in, and then any starting values: `spawn(Coin, 100, 200, { worth: 5 })`.",
        call,
      );
    const scene = this.sceneName(from);
    const known = this.scene?.spawnValues?.[scene];
    const given = values?.props.length && {
      values: values.props.map((p) => ({ name: p.key, value: this.expr(p.value, known?.[p.key]) })),
    };
    if (at.length === 1)
      return { kind: "spawnIn", id, scene, node: this.nodeRef(at[0]!), ...given };
    return {
      kind: "spawn",
      id,
      scene,
      x: this.expr(at[0]!, types.number),
      y: this.expr(at[1]!, types.number),
      ...given,
    };
  }

  private tween(call: SExpr & { kind: "call" }, id: string, wait: boolean): Stmt {
    const [node, to, seconds, ease] = call.args;
    const shape = 'Write a tween as `tween(Node, { x: 100 }, 1, "linear")`.';
    if (!node || to?.kind !== "object" || to.props.length !== 1 || !seconds) this.fail(shape, call);
    const easeName = ease ? (ease.kind === "str" ? ease.value : this.fail(shape, ease)) : "linear";
    if (!isEase(easeName))
      this.fail(`Pick an ease: ${EASES.map((e) => `"${e.value}"`).join(", ")}.`, ease!);
    const prop = to.props[0]!;
    const part = node.kind === "member" ? this.propPart(node, prop.key) : undefined;
    return {
      kind: "tween",
      id,
      node: part?.node ?? this.nodeRef(node),
      name: part?.name ?? prop.key,
      to: this.expr(prop.value, types.number),
      seconds: this.expr(seconds, types.number),
      ease: easeName,
      wait,
    };
  }

  private builtin(expr: SExpr): Expr | undefined {
    for (const pattern of builtinPatterns()) {
      const bound = new Map<number, SExpr>();
      if (!match(pattern.expr, expr, bound)) continue;
      // A name the script declares itself wins over a builtin that's a plain call.
      if (
        expr.kind === "call" &&
        expr.callee.kind === "ident" &&
        (this.isVariable(expr.callee.name) || this.functions.has(expr.callee.name))
      )
        continue;
      // `Node.length` is a prop called length; `Store.tasks.length` is still the list's.
      if (
        pattern.name === "length" &&
        expr.kind === "member" &&
        ((expr.object.kind === "ident" && this.isNode(expr.object.name)) ||
          this.copyPart(expr.object, "length"))
      )
        continue;
      if (pattern.bare && !this.awaited.has(expr)) this.fail(missingAwait(expr), expr);
      const args: Expr[] = [];
      for (let i = 0; i < pattern.arity; i++) {
        const arg = bound.get(i);
        if (!arg) return undefined;
        const list =
          pattern.name === "push" && i === 1 ? this.staticType(bound.get(0)!) : undefined;
        args.push(this.expr(arg, list?.kind === "list" ? list.element : undefined));
      }
      return { kind: "call", id: this.id(), name: pattern.name, args };
    }
    return undefined;
  }

  expr(expr: SExpr, expected?: Type): Expr {
    const out = this.lowerExpr(expr, expected);
    this.spans.set(out.id, { from: expr.from, to: expr.to });
    return out;
  }

  private lowerExpr(expr: SExpr, expected?: Type): Expr {
    this.noteAwait(expr);
    const id = this.id();
    const builtin = this.builtin(expr);
    if (builtin) return builtin;
    switch (expr.kind) {
      case "num":
        return { kind: "number", id, value: expr.value };
      case "str":
        return { kind: "text", id, value: expr.value };
      case "bool":
        return { kind: "boolean", id, value: expr.value };
      case "hole":
        return { kind: "hole", id };
      case "null":
        this.fail(
          'Sprocket doesn\'t have `null` or `undefined` yet: use a value, like `0` or `""`.',
          expr,
        );
      // falls through
      case "ident":
        // Reserved, so they can only be the numbers.
        if (expr.name === "Infinity" || expr.name === "NaN")
          return { kind: "number", id, value: Number(expr.name) };
        return { kind: "var", id, name: expr.name };
      case "this":
        if (this.self === "script") this.fail("Use a field of `this`, like `this.x`.", expr);
        return { kind: "this", id };
      case "unary": {
        if (expr.op === "-" && expr.operand.kind === "num")
          return { kind: "number", id, value: -expr.operand.value };
        if (expr.op === "-" && expr.operand.kind === "ident" && expr.operand.name === "Infinity")
          return { kind: "number", id, value: -Infinity };
        if (expr.op === "-")
          return {
            kind: "unary",
            id,
            op: "negate",
            operand: this.expr(expr.operand, types.number),
          };
        if (expr.op === "!")
          return { kind: "unary", id, op: "not", operand: this.expr(expr.operand, types.boolean) };
        if (expr.op === "+") return this.expr(expr.operand);
        this.fail("Sprocket doesn't support `typeof` yet.", expr);
      }
      // falls through
      case "await":
        return this.expr(expr.operand, expected);
      case "binary": {
        const op = BINARY[expr.op];
        if (!op) this.fail(`Sprocket doesn't support \`${expr.op}\` yet.`, expr);
        if (op === "and" || op === "or") {
          // `tags || []`: the list is one of what's beside it.
          const left = this.expr(expr.left, expected);
          const beside = expected ?? this.staticType(expr.left) ?? literalType(left);
          return { kind: "binary", id, op, left, right: this.expr(expr.right, beside) };
        }
        return { kind: "binary", id, op, left: this.expr(expr.left), right: this.expr(expr.right) };
      }
      case "cond":
        return {
          kind: "conditional",
          id,
          condition: this.expr(expr.condition, types.boolean),
          // oxlint-disable-next-line unicorn/no-thenable -- `then` is the tree's branch field, never awaited
          then: this.expr(expr.then, expected),
          otherwise: this.expr(expr.otherwise, expected),
        };
      case "array": {
        const element = expected?.kind === "list" ? expected.element : undefined;
        const items = expr.items.map((item) => this.expr(item, element));
        const list: Expr = { kind: "list", id, elementType: element ?? inferElement(items), items };
        if (!element) markGuessed(list);
        return list;
      }
      case "object": {
        const name = expected?.kind === "record" ? expected.name : this.recordWithFields(expr);
        if (!name) this.fail("Say which record type this is, like `let goal: Goal = { … }`.", expr);
        const record = this.records.get(name);
        return {
          kind: "record",
          id,
          name,
          fields: expr.props.map((p) => ({
            name: p.key,
            value: this.expr(p.value, record?.fields.find((f) => f.name === p.key)?.type),
          })),
        };
      }
      case "member":
        return this.member(expr, id);
      case "index":
        return {
          kind: "index",
          id,
          target: this.expr(expr.object),
          index: this.expr(expr.index, types.number),
        };
      case "call":
        return this.call(expr, id);
      case "new": {
        if (expr.callee.kind !== "ident")
          this.fail("Name the class to make, like `new Dog()`.", expr.callee);
        return {
          kind: "new",
          id,
          name: expr.callee.name,
          args: expr.args.map((a) => this.expr(a)),
        };
      }
      case "arrow":
        this.fail("Sprocket only reads arrow functions as an event's code.", expr);
      // falls through
      case "assign":
      case "update":
        this.fail("Set things on their own line.", expr);
      // falls through
      case "super":
        if (this.self !== "class")
          this.fail("Only a class that extends another has `super`.", expr);
        return { kind: "parent", id };
    }
  }

  /** `{ transition: "fade" }` after a scene or subscene to go to. */
  private transitionOption(options: SExpr): { transition?: string } {
    const prop = options.kind === "object" && options.props.length === 1 ? options.props[0] : null;
    if (prop?.key !== "transition" || prop.value.kind !== "str")
      this.fail('Pick a transition like this: `{ transition: "fade" }`.', options);
    return { transition: (prop!.value as SExpr & { kind: "str" }).value };
  }

  /** The one record type with exactly these fields. */
  private recordWithFields(expr: SExpr & { kind: "object" }): string | undefined {
    const keys = expr.props
      .map((p) => p.key)
      .sort()
      .join(",");
    const found = [...this.records.values()].filter(
      (r) =>
        r.fields
          .map((f) => f.name)
          .sort()
          .join(",") === keys,
    );
    return found.length === 1 ? found[0]!.name : undefined;
  }

  /** `this.position.x` or `ball.physics.velocity.x`: a prop under a group, read and set by its path. */
  private propPart(object: SExpr, name: string): { node: string; name: string } | undefined {
    const at = this.propPath(object);
    if (!at) return undefined;
    const path = `${at.path}.${name}`;
    return this.propType(at.node, path) ? { node: at.node, name: path } : undefined;
  }

  private propPath(expr: SExpr): { node: string; path: string } | undefined {
    if (expr.kind !== "member") return undefined;
    const node =
      this.selfNode(expr.object) ??
      (expr.object.kind === "ident" && this.isNode(expr.object.name)
        ? expr.object.name
        : undefined);
    if (node) return this.ownField(expr.object, expr.name) ? undefined : { node, path: expr.name };
    const inner = this.propPath(expr.object);
    return inner && { node: inner.node, path: `${inner.path}.${expr.name}` };
  }

  /** `this.x`, or `Stats.x` for a static one: the script's own variable. */
  private ownField(object: SExpr, name: string) {
    if (this.self !== "script" || !this.globals.has(name)) return false;
    if (object.kind === "this") {
      // Blocks name a variable without `this`, so the nearest one would win.
      if (this.isLocal(name))
        this.fail(
          `\`${name}\` is also a variable or input here, so \`this.${name}\` can't be told from it. Rename one of them.`,
          object,
        );
      return true;
    }
    const global = this.globals.get(name)!;
    const isStatic = global.static || this.scene?.singleton;
    return object.kind === "ident" && object.name === this.scriptName && !!isStatic;
  }

  private member(expr: SExpr & { kind: "member" }, id: string): Expr {
    const { object, name } = expr;
    if (this.ownField(object, name)) return { kind: "var", id, name };
    const part = this.propPart(object, name);
    if (part) return { kind: "prop", id, node: part.node, name: part.name };
    const copy = this.copyPart(object, name);
    if (copy) return { kind: "field", id, target: this.expr(copy.of), name: copy.name };
    if (object.kind === "this" && this.self === "script") {
      if (this.globals.has(name)) return { kind: "var", id, name };
      return { kind: "prop", id, node: SELF, name };
    }
    const self = this.selfNode(object);
    if (self) return { kind: "prop", id, node: self, name };
    if (object.kind === "ident" && !this.isVariable(object.name)) {
      if (this.isNode(object.name)) return { kind: "prop", id, node: object.name, name };
      if (this.classNames.has(object.name))
        return { kind: "static", id, className: object.name, name };
    }
    return { kind: "field", id, target: this.expr(object), name };
  }

  private call(expr: SExpr & { kind: "call" }, id: string): Expr {
    const { callee, args } = expr;
    if (callee.kind === "ident") {
      if (callee.name === "isPrefabOf" && !this.isVariable(callee.name)) {
        if (args.length !== 2) this.fail("`isPrefabOf` takes a node, then a prefab.", expr);
        return { kind: "isA", id, node: this.expr(args[0]!), scene: this.sceneName(args[1]!) };
      }
      const fn = this.functions.get(callee.name);
      if (!this.awaited.has(expr)) this.unawaited.push({ key: callee.name, expr });
      return {
        kind: "call",
        id,
        name: callee.name,
        args: args.map((a, i) => this.expr(a, fn?.params[i]?.type)),
      };
    }
    if (callee.kind === "member") {
      const { object, name } = callee;
      if (object.kind === "this" && this.self === "script" && this.functions.has(name)) {
        const fn = this.functions.get(name)!;
        if (!this.awaited.has(expr)) this.unawaited.push({ key: name, expr });
        return {
          kind: "call",
          id,
          name,
          args: args.map((a, i) => this.expr(a, fn.params[i]?.type)),
        };
      }
      if (
        object.kind === "ident" &&
        !this.isVariable(object.name) &&
        this.classNames.has(object.name)
      )
        return {
          kind: "staticCall",
          id,
          className: object.name,
          name,
          args: args.map((a) => this.expr(a)),
        };
      if (this.selfNode(object) || (object.kind === "ident" && this.isNode(object.name)))
        this.fail(`Call \`${name}()\` on its own line.`, expr);
      if (!this.awaited.has(expr)) this.unawaited.push({ key: methodKey(name), expr });
      return {
        kind: "method",
        id,
        target: this.expr(object),
        name,
        args: args.map((a) => this.expr(a)),
      };
    }
    this.fail("Sprocket can't call this.", callee);
  }
}

// Without scene info, the nodes the program used before are still nodes.
function nodesIn(program: Program | undefined): Set<string> {
  const names = new Set<string>();
  const visit = (value: unknown) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) return value.forEach(visit);
    const node: { node?: unknown; kind?: unknown } = value;
    const copies = node.kind === "signal" && fromCopies(node as ScriptEvent);
    if (typeof node.node === "string" && node.node !== SELF && node.kind !== "isA" && !copies)
      names.add(node.node);
    for (const child of Object.values(node)) visit(child);
  };
  visit(program);
  return names;
}

const ends = (stmt: Stmt) =>
  ["return", "break", "continue", "deleteClone"].includes(stmt.kind) ||
  (stmt.kind === "forever" && !breaksOut(stmt.body));

function isIdent(expr: SExpr | undefined, name: string): boolean {
  return expr?.kind === "ident" && expr.name === name;
}

function isTrue(expr: SExpr) {
  return expr.kind === "bool" && expr.value;
}

function isNextFrame(expr: SExpr) {
  const call = expr.kind === "await" ? expr.operand : expr;
  return call.kind === "call" && isIdent(call.callee, "nextFrame") && !call.args.length;
}

function isStore(stmt: SStmt & { kind: "var" }) {
  return stmt.decl === "const" && stmt.init?.kind === "str" && stmt.init.value === `${stmt.name}:`;
}

function isEventMethod(m: SMember) {
  if (m.kind !== "method") return false;
  if (m.decorators.length) return true;
  return !m.fn!.returns && /^(start|startAsClone|update)\d*$/.test(m.name);
}

function mentions(node: unknown, name: string): boolean {
  if (!node || typeof node !== "object") return false;
  if (Array.isArray(node)) return node.some((n) => mentions(n, name));
  if ("kind" in node && node.kind === "ident" && "name" in node && node.name === name) return true;
  return Object.values(node).some((v) => mentions(v, name));
}

// A load from `$cloud:` instead of `$saved:` is a variable the cloud kind keeps.
function storageOf(init: SExpr): string | undefined {
  const arg = init.kind === "call" ? init.args[0] : undefined;
  const get = arg?.kind === "binary" ? arg.left : undefined;
  const key = get?.kind === "call" ? get.args[0] : undefined;
  const store = key?.kind === "str" ? savedStoreOf(key.value) : undefined;
  return store && store !== SAVED_STORE ? store.slice(1) : undefined;
}

function savedKeyOf(init: SExpr): string | undefined {
  // JSON.parse(localStorage.getItem("$saved:…") ?? "null")
  if (init.kind !== "call" || init.args.length !== 1) return undefined;
  const { callee } = init;
  if (callee.kind !== "member" || !isIdent(callee.object, "JSON") || callee.name !== "parse")
    return undefined;
  const arg = init.args[0]!;
  if (arg.kind !== "binary" || arg.op !== "??") return undefined;
  const get = arg.left;
  if (
    get.kind !== "call" ||
    get.callee.kind !== "member" ||
    !isIdent(get.callee.object, "localStorage")
  )
    return undefined;
  const key = get.args[0];
  if (key?.kind !== "str") return undefined;
  const store = savedStoreOf(key.value);
  return store && key.value.slice(store.length + 1);
}

/** `$saved`, or `$` and an extension variable kind (`$cloud`), from the start of a saved variable's key. */
function savedStoreOf(key: string) {
  const store = key.slice(0, key.indexOf(":"));
  return store === SAVED_STORE || (store.startsWith("$") && STORAGE_ID.test(store.slice(1)))
    ? store
    : undefined;
}

function savedSave(expr: SExpr): string | undefined {
  if (expr.kind !== "call" || expr.callee.kind !== "member") return undefined;
  if (!isIdent(expr.callee.object, "localStorage") || expr.callee.name !== "setItem")
    return undefined;
  const key = expr.args[0];
  if (key?.kind !== "str" || !savedStoreOf(key.value)) return undefined;
  return key.value;
}

function literalType(value: Expr): Type | undefined {
  if (value.kind === "number") return types.number;
  if (value.kind === "text") return types.text;
  if (value.kind === "boolean") return types.boolean;
  if (value.kind === "list") return types.list(value.elementType);
  if (value.kind === "record") return types.record(value.name);
  if (value.kind === "new") return types.instance(value.name);
  return undefined;
}

function inferElement(items: Expr[]): Type {
  const found = items.map(literalType).filter((t) => t !== undefined);
  if (!items.length || found.length < items.length) return types.any;
  return unionOf(found);
}

function calleeText(expr: SExpr): string {
  if (expr.kind === "ident") return expr.name;
  if (expr.kind === "this") return "this";
  if (expr.kind === "member") return `${calleeText(expr.object)}.${expr.name}`;
  return "…";
}

function missingAwait(expr: SExpr) {
  const name = expr.kind === "call" ? `${calleeText(expr.callee)}(…)` : "this";
  return `\`${name}\` returns a Promise, add \`await\` before it to wait for its call.`;
}

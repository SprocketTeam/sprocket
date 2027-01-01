import {
  descriptionOf,
  eventParams,
  SELF,
  type BinaryOp,
  type ClassDecl,
  type Expr,
  type ExtensionFields,
  type FieldInit,
  type FieldDecl,
  type FunctionDecl,
  type LetStmt,
  type Param,
  type Program,
  type SceneInfo,
  type Script,
  type Stmt,
  type Type,
} from "../ast.ts";
import { builtins, savedKey, storeKeyPrefix } from "../builtins.ts";
import { bodiesOf, check, methodKey, pauses, walkStmts } from "../check.ts";
import { findBlock } from "../extensions.ts";
import { fromCopies, sceneInCode } from "../copies.ts";
import { codeName, identifierOf, mapNames } from "../names.ts";
import type { PrintOptions, PrintResult } from "../language.ts";
import { changedVariable, impliedType, literalType, usedNodes, usesSelf } from "../printing.ts";
import { P, PY_BUILTINS, type Arg } from "./builtins.ts";

const BINARY: Record<BinaryOp, { text: string; prec: number }> = {
  "+": { text: "+", prec: P.additive },
  "-": { text: "-", prec: P.additive },
  "*": { text: "*", prec: P.multiplicative },
  "/": { text: "/", prec: P.multiplicative },
  "%": { text: "%", prec: P.multiplicative },
  "&": { text: "&", prec: P.bitAnd },
  "|": { text: "|", prec: P.bitOr },
  "^": { text: "^", prec: P.bitXor },
  "<<": { text: "<<", prec: P.shift },
  ">>": { text: ">>", prec: P.shift },
  "==": { text: "==", prec: P.compare },
  "!=": { text: "!=", prec: P.compare },
  "<": { text: "<", prec: P.compare },
  ">": { text: ">", prec: P.compare },
  "<=": { text: "<=", prec: P.compare },
  ">=": { text: ">=", prec: P.compare },
  and: { text: "and", prec: P.and },
  or: { text: "or", prec: P.or },
};

const KEYWORDS = new Set(
  (
    "False None True and as assert async await break class continue def del elif else except " +
    "finally for from global if import in is lambda nonlocal not or pass raise return try while with yield"
  ).split(" "),
);

// Python's builtins and the modules the printed code imports: a learner's name would hide them.
const TAKEN = new Set(
  (
    "abs aiter all anext any ascii bin bool breakpoint bytearray bytes callable chr classmethod " +
    "compile complex copyright credits delattr dict dir divmod enumerate eval exec exit filter " +
    "float format frozenset getattr globals hasattr hash help hex id input int isinstance " +
    "issubclass iter len license list locals map max memoryview min next object oct open ord pow " +
    "print property quit range repr reversed round set setattr slice sorted staticmethod str sum " +
    "super tuple type vars zip math random dataclass Any ClassVar sprocket scenes"
  ).split(" "),
);

/** A name that is a Python keyword or builtin gets a trailing `_`, as PEP 8 suggests. */
const pyName = (name: string) => {
  const code = codeName(name);
  return KEYWORDS.has(code) || TAKEN.has(code) ? `${code}_` : code;
};

/** Prints the program tree as Python, for reading only: what has no clean Python equivalent prints as a close approximation. */
export function printPython(
  program: Program,
  asyncFunctions: Set<string> = check(program).asyncFunctions,
  scene?: SceneInfo,
  options: PrintOptions = {},
): PrintResult {
  const own = new Set(program.functions.map((f) => f.name));
  // A call to a Sprocket builtin keeps its name: PY_BUILTINS prints it.
  const code = mapNames(program, (name, node) =>
    node.kind === "call" && builtins[name] && !own.has(name) ? name : pyName(name),
  );
  const async = new Set(
    [...asyncFunctions].map((k) => (k.startsWith(".") ? `.${pyName(k.slice(1))}` : pyName(k))),
  );
  const types = () => check(program, scene).types;
  return new PythonPrinter(code, async, types, scene, options).run();
}

class PythonPrinter {
  private readonly out: string[] = [];
  private readonly lines = new Map<string, number>();
  private readonly noted = new Set<string>();
  private runtime = new Set<string>();
  private modules = new Set<string>();
  private typing = new Set<string>();
  private readonly abc = new Set<string>();
  private scenes = new Set<string>();
  private nodeModules = new Map<string, Set<string>>();
  private extensions = new Set<string>();
  private readonly usedNames: Set<string>;
  private readonly usedNodes: Set<string>;
  private readonly globalNames: Set<string>;
  private readonly savedNames: Set<string>;
  private depth = 0;
  private statements = 0;
  private dataclass = false;
  private members: { fields: Set<string>; methods: Set<string> } | null = null;
  private locals: Set<string>[] = [];

  constructor(
    private readonly program: Program,
    private readonly asyncFunctions: Set<string>,
    private readonly typesOf: () => Map<string, Type>,
    private readonly scene?: SceneInfo,
    private readonly options: PrintOptions = {},
  ) {
    this.usedNames = collectNames(program);
    this.usedNodes = usedNodes(program);
    this.globalNames = new Set(program.globals.map((g) => g.name));
    this.savedNames = new Set(program.globals.filter((g) => g.saved).map((g) => g.name));
  }

  private get asClass() {
    const { className } = this.options;
    if (!className || !this.scene?.self || !this.scene.game) return undefined;
    const type = this.scene.nodes[this.scene.self]?.type ?? "Node";
    const name = pyName(className);
    return { name: name === type ? `${name}Script` : name, extends: type };
  }

  private isStatic(global: LetStmt) {
    return !!global.static || !!this.scene?.singleton;
  }

  private member(name: string, kind: "fields" | "methods"): string {
    if (this.locals.some((scope) => scope.has(name))) return name;
    if (!this.members?.[kind].has(name)) return name;
    const global = kind === "fields" && this.program.globals.find((g) => g.name === name);
    if (global && this.isStatic(global)) return `${this.asClass!.name}.${name}`;
    return `self.${name}`;
  }

  private node(name: string): string {
    if (name === SELF) return "self";
    if (this.members && name === this.scene?.self) return "self";
    this.importNode(name);
    return name;
  }

  private importNode(name: string) {
    const info = this.scene?.nodes[name];
    if (!info || (this.asClass && (name === this.scene?.self || name === this.asClass.name)))
      return;
    const module = info.module?.replace(/^\.\//, "") ?? "scene";
    this.nodeModules.set(module, (this.nodeModules.get(module) ?? new Set()).add(name));
  }

  private scoped(names: string[], body: () => void) {
    this.locals.push(new Set(names));
    body();
    this.locals.pop();
  }

  run(): PrintResult {
    const { records, globals, functions, scripts } = this.program;

    for (const record of records) {
      this.dataclass = true;
      this.line("@dataclass");
      this.line(`class ${record.name}:`, record.id);
      this.body(() => {
        for (const field of record.fields) this.line(`${field.name}: ${this.type(field.type)}`);
      });
      this.blank();
    }

    const asClass = this.asClass;
    if (!asClass && usesSelf(this.program)) {
      this.runtime.add("currentNode");
      this.line("self = currentNode()");
      this.blank();
    }

    const stores = this.program.stores ?? [];
    for (const store of stores)
      this.line(`${store.name} = ${JSON.stringify(storeKeyPrefix(store.name))}`, store.id);
    if (stores.length) this.blank();

    for (const decl of this.program.classes ?? []) {
      this.class(decl);
      this.blank();
    }

    if (asClass) {
      this.scriptClass(asClass);
      return this.finish();
    }

    for (const global of globals) this.stmt(global);
    if (globals.length) this.blank();

    for (const fn of functions) {
      this.function(fn);
      this.blank();
    }

    const taken = new Set([
      ...this.usedNames,
      ...functions.map((f) => f.name),
      ...this.globalNames,
    ]);
    for (const script of scripts) {
      const write = () => this.handler(script, uniqueName(taken));
      if (script.disabled) this.commentOut(write);
      else write();
      this.blank();
    }

    return this.finish();
  }

  private finish(): PrintResult {
    while (this.out[this.out.length - 1] === "") this.out.pop();
    const header: string[] = [];
    const std = [...this.modules].sort();
    if (this.dataclass) std.push("from dataclasses import dataclass");
    if (this.abc.size) std.push(`from abc import ${[...this.abc].sort().join(", ")}`);
    if (this.typing.size) std.push(`from typing import ${[...this.typing].sort().join(", ")}`);
    header.push(...std);
    const from = (module: string, names: Set<string>) => {
      if (!names.size) return;
      const sorted = [...names].sort();
      const line = `from ${module} import ${sorted.join(", ")}`;
      if (line.length <= 100) header.push(line);
      else header.push(`from ${module} import (`, ...sorted.map((n) => `    ${n},`), ")");
    };
    from("sprocket", this.runtime);
    from("sprocket.extensions", this.extensions);
    from("scenes", this.scenes);
    for (const [module, names] of [...this.nodeModules].sort(([a], [b]) => a.localeCompare(b)))
      from(module, names);
    if (header.length) header.push("", "");
    for (const [id, line] of this.lines) this.lines.set(id, line + header.length);
    return { code: [...header, ...this.out].join("\n") + "\n", lines: this.lines };
  }

  private handler(script: Script, name: (base: string) => string, self = false) {
    const { event } = script;
    let base: string;
    if (event.kind === "started") {
      base = "start";
      if (!self) this.decorator("@onStart", "onStart");
    } else if (event.kind === "cloned") {
      base = "startAsClone";
      if (!self) this.decorator("@onClone", "onClone");
    } else if (event.kind === "frame") {
      base = "update";
      if (!self) this.decorator("@onFrame", "onFrame");
    } else if (event.kind === "key") {
      const on = event.up ? "onKeyUp" : "onKey";
      base = `on${identifierOf(event.key)}Key${event.up ? "Up" : ""}`;
      this.decorator(`@${on}(${JSON.stringify(event.key)})`, on);
    } else if (event.kind === "signal") {
      base = `on${identifierOf(event.node)}${identifierOf(event.signal)}`;
      const from = fromCopies(event) ? this.sceneRef(event.node) : event.node;
      if (!fromCopies(event)) this.importNode(event.node);
      const filter = event.filter === undefined ? "" : `, ${JSON.stringify(event.filter)}`;
      this.decorator(`@on(${from}.${event.signal}${filter})`, "on");
    } else if (event.kind === "subsceneStarted") {
      base = "onSubsceneStart";
      this.runtime.add("subscenes");
      this.decorator("@on(subscenes.started)", "on");
    } else {
      base = `on${identifierOf(event.block)}`;
      this.line(`@${this.extensionCall(event.extension, event.block, event.fields, [])}`);
    }
    const params = eventParams(event);
    const isAsync = pauses(script.body, this.asyncFunctions) ? "async " : "";
    const list = [...(self ? ["self"] : []), ...params.map((p) => this.param(p))].join(", ");
    this.line(`${isAsync}def ${name(base)}(${list}):`, script.id);
    this.body(() =>
      this.scoped(
        params.map((p) => p.name),
        () => {
          if (!self) this.globals(script.body, params);
          this.block(script.body);
        },
      ),
    );
  }

  private decorator(text: string, name: string) {
    this.runtime.add(name);
    this.line(text);
  }

  private scriptClass(decl: { name: string; extends: string }) {
    const { globals, functions, scripts } = this.program;
    this.runtime.add(decl.extends);
    this.members = {
      fields: new Set(globals.map((g) => g.name)),
      methods: new Set(functions.map((f) => f.name)),
    };
    const name = uniqueName(new Set([...this.members.fields, ...this.members.methods]));
    this.line(`class ${decl.name}(${decl.extends}):`);
    this.body(() => {
      let section = false;
      const gap = () => {
        if (section) this.blank();
        section = true;
      };
      const statics = globals.filter((g) => this.isStatic(g));
      const empty = globals.filter((g) => !this.isStatic(g) && g.value.kind === "hole");
      for (const global of statics) {
        section = true;
        const type = global.type ?? impliedType(global.value) ?? literalType(global.value);
        this.typing.add("ClassVar");
        const value = global.value.kind === "hole" ? "" : ` = ${this.expr(global.value)}`;
        const annotation = type ? `ClassVar[${this.type(type)}]` : "ClassVar";
        this.line(`${global.name}: ${annotation}${value}`, global.id);
      }
      for (const global of empty) {
        section = true;
        const type = global.type ?? impliedType(global.value);
        this.line(`${global.name}: ${type ? this.type(type) : "Any"}`, global.id);
        if (!type) this.typing.add("Any");
      }
      const fields = globals.filter((g) => !this.isStatic(g) && g.value.kind !== "hole");
      const saved = globals.filter((g) => g.saved);
      const hats = scripts.filter((s) => s.event.kind === "extension");
      if (fields.length || saved.length) {
        gap();
        this.line("def __init__(self):");
        this.body(() => {
          this.line("super().__init__()");
          for (const global of fields) {
            const type = global.type ?? impliedType(global.value);
            const annotation = type ? `: ${this.type(type)}` : "";
            this.line(`self.${global.name}${annotation} = ${this.expr(global.value)}`, global.id);
          }
          for (const global of saved) this.loadSaved(global);
        });
      }
      for (const fn of functions) {
        gap();
        this.function(fn, true);
      }
      for (const script of [...scripts.filter((s) => s.event.kind !== "extension"), ...hats]) {
        gap();
        const write = () => this.handler(script, name, true);
        if (script.disabled) this.commentOut(write);
        else write();
      }
    });
    this.members = null;
  }

  private loadSaved(stmt: LetStmt) {
    const target = this.member(stmt.name, "fields");
    this.runtime.add("storage");
    this.line(`${target} = storage.get(${this.savedKey(stmt.name)}, ${target})`);
  }

  private savedKey(name: string) {
    const storage = this.program.globals.find((g) => g.name === name)?.storage;
    return JSON.stringify(savedKey(name, this.options.className, storage));
  }

  private saveAfter(stmt: Stmt) {
    const name = changedVariable(stmt);
    if (!name || !this.savedNames.has(name) || this.locals.some((scope) => scope.has(name))) return;
    this.runtime.add("storage");
    this.line(`storage[${this.savedKey(name)}] = ${this.member(name, "fields")}`);
  }

  /** Whether the nearest loop is a "forever". */
  private inForever = false;

  private loop(body: Stmt[], names: string[] = [], forever = false) {
    const outer = this.inForever;
    this.inForever = forever;
    this.body(() => {
      this.block(body, names);
      if (forever) this.line("await nextFrame()");
    });
    this.inForever = outer;
  }

  /** `range` only takes whole numbers, and stops before its end. */
  private whole(expr: Expr, past = 0): string {
    if (expr.kind === "number" && Number.isInteger(expr.value)) return String(expr.value + past);
    const end = past && ` ${past > 0 ? "+" : "-"} 1`;
    return `int(${this.expr(expr)})${end || ""}`;
  }

  /** A function that sets a module-level variable has to say so first. */
  private globals(body: Stmt[], params: Param[]) {
    if (this.members) return;
    const local = new Set(params.map((p) => p.name));
    const set = new Set<string>();
    for (const node of walkStmts(body)) {
      if (node.kind === "let") local.add(node.name);
      if (node.kind === "forEach" || node.kind === "count") local.add(node.item);
      if (node.kind === "set" && this.globalNames.has(node.name)) set.add(node.name);
    }
    const names = [...set].filter((n) => !local.has(n));
    if (names.length) this.line(`global ${names.join(", ")}`);
  }

  private function(fn: FunctionDecl, self = false, isStatic = false) {
    const key = self && !this.members ? methodKey(fn.name) : fn.name;
    const isAsync =
      this.asyncFunctions.has(key) ||
      this.asyncFunctions.has(methodKey(fn.name)) ||
      pauses(fn.body, this.asyncFunctions);
    if (isStatic) this.line("@staticmethod");
    const params = [...(self && !isStatic ? ["self"] : []), ...fn.params.map((p) => this.param(p))];
    this.line(
      `${isAsync ? "async " : ""}def ${fn.name}(${params.join(", ")}) -> ${this.type(fn.returns)}:`,
      fn.id,
    );
    const description = descriptionOf(fn.body);
    const body = description ? fn.body.slice(1) : fn.body;
    this.body(() => {
      if (description) this.docstring(description, fn.body[0]!.id);
      this.scoped(
        fn.params.map((p) => p.name),
        () => {
          this.globals(fn.body, fn.params);
          this.block(body);
        },
      );
    });
  }

  private docstring(text: string, id: string) {
    const lines = text.replaceAll('"""', '\\"\\"\\"').split("\n");
    if (lines.length === 1) return this.line(`"""${lines[0]}"""`, id);
    this.line('"""', id);
    for (const line of lines) this.line(line);
    this.line('"""');
  }

  private fieldType(field: FieldDecl) {
    const type = this.type(field.type);
    if (!field.readonly) return type;
    this.typing.add("Final");
    return `Final[${type}]`;
  }

  private class(decl: ClassDecl) {
    if (decl.abstract && !decl.extends) this.abc.add("ABC");
    const parent = decl.extends ?? (decl.abstract && "ABC");
    this.line(`class ${decl.name}${parent ? `(${parent})` : ""}:`, decl.id);
    const fields = decl.members.filter((m): m is FieldDecl => m.kind === "field");
    const initialized = fields.filter((f) => !f.static && f.value);
    const ctor = decl.members.find((m) => m.kind === "constructor");
    this.body(() => {
      let section = false;
      const gap = () => {
        if (section) this.blank();
        section = true;
      };
      for (const field of fields) {
        if (field.static && field.readonly) {
          const value = field.value ? ` = ${this.expr(field.value)}` : "";
          this.line(`${field.name}: ${this.fieldType(field)}${value}`, field.id);
        } else if (field.static) {
          this.typing.add("ClassVar");
          const value = field.value ? ` = ${this.expr(field.value)}` : "";
          this.line(`${field.name}: ClassVar[${this.type(field.type)}]${value}`, field.id);
        } else if (!field.value) {
          this.line(`${field.name}: ${this.fieldType(field)}`, field.id);
        } else continue;
        section = true;
      }
      const inits = () => {
        for (const field of initialized)
          this.line(
            `self.${field.name}: ${this.fieldType(field)} = ${this.expr(field.value!)}`,
            field.id,
          );
      };
      if (!ctor && initialized.length) {
        gap();
        this.line("def __init__(self):");
        this.body(() => {
          if (decl.extends) this.line("super().__init__()");
          inits();
        });
      }
      for (const member of decl.members) {
        if (member.kind === "field") continue;
        gap();
        if (member.kind === "method" && member.abstract) {
          this.abc.add("abstractmethod");
          this.line("@abstractmethod");
        }
        if (member.kind === "method") {
          this.function(member, true, member.static);
          continue;
        }
        const params = ["self", ...member.params.map((p) => this.param(p))];
        this.line(`def __init__(${params.join(", ")}):`, member.id);
        const [first, ...rest] = member.body;
        const leadsWithSuper = first?.kind === "super";
        this.body(() =>
          this.scoped(
            member.params.map((p) => p.name),
            () => {
              if (leadsWithSuper) this.block([first]);
              inits();
              this.block(leadsWithSuper ? rest : member.body);
            },
          ),
        );
      }
    });
  }

  private block(body: Stmt[], names: string[] = []) {
    this.scoped(names, () => {
      for (const stmt of body) {
        const write = () => {
          this.stmt(stmt);
          this.saveAfter(stmt);
        };
        if (stmt.disabled) this.commentOut(write);
        else write();
      }
    });
  }

  private commentOut(write: () => void) {
    const from = this.out.length;
    const { runtime, modules, typing, scenes, nodeModules, extensions, statements } = this;
    this.runtime = new Set();
    this.modules = new Set();
    this.typing = new Set();
    this.scenes = new Set();
    this.nodeModules = new Map();
    this.extensions = new Set();
    this.scoped([], write);
    Object.assign(this, { runtime, modules, typing, scenes, nodeModules, extensions, statements });
    const indent = 4 * this.depth;
    for (let i = from; i < this.out.length; i++)
      this.out[i] = `${this.out[i]!.slice(0, indent)}# ${this.out[i]!.slice(indent)}`;
  }

  private stmt(stmt: Stmt, keyword = "if"): void {
    switch (stmt.kind) {
      case "let": {
        this.locals.at(-1)?.add(stmt.name);
        const type = stmt.type ?? impliedType(stmt.value);
        const annotation = type ? `: ${this.type(type)}` : "";
        if (stmt.value.kind !== "hole")
          this.line(`${stmt.name}${annotation} = ${this.expr(stmt.value)}`, stmt.id);
        else if (type) this.line(`${stmt.name}${annotation}`, stmt.id);
        else this.line(`${stmt.name} = None`, stmt.id);
        if (stmt.saved) this.loadSaved(stmt);
        return;
      }
      case "set":
        return this.line(`${this.member(stmt.name, "fields")} = ${this.expr(stmt.value)}`, stmt.id);
      case "setField":
        return this.line(
          `${this.expr(stmt.target, P.postfix)}.${stmt.name} = ${this.expr(stmt.value)}`,
          stmt.id,
        );
      case "setIndex":
        return this.line(
          `${this.expr(stmt.target, P.postfix)}[${this.expr(stmt.index)}] = ${this.expr(stmt.value)}`,
          stmt.id,
        );
      case "setProp":
        return this.line(
          `${this.node(stmt.node)}.${stmt.name} = ${this.expr(stmt.value)}`,
          stmt.id,
        );
      case "nodeCall":
        return this.line(
          `${this.node(stmt.node)}.${stmt.name}(${this.args(stmt.args ?? [])})`,
          stmt.id,
        );
      case "tween": {
        this.runtime.add("tween");
        const dot = stmt.name.lastIndexOf(".");
        const [vector, field] = dot > 0 ? [stmt.name.slice(0, dot), stmt.name.slice(dot + 1)] : [];
        const target = vector ? `${this.node(stmt.node)}.${vector}` : this.node(stmt.node);
        const to = `{${JSON.stringify(field ?? stmt.name)}: ${this.expr(stmt.to)}}`;
        const call = `tween(${target}, ${to}, ${this.expr(stmt.seconds)}, ${JSON.stringify(stmt.ease)})`;
        return this.line(`${stmt.wait ? "await " : ""}${call}`, stmt.id);
      }
      case "setStatic":
        return this.line(`${stmt.className}.${stmt.name} = ${this.expr(stmt.value)}`, stmt.id);
      case "super":
        return this.line(`super().__init__(${this.args(stmt.args)})`, stmt.id);
      case "expr":
        return this.line(this.expr(stmt.expr), stmt.id);
      case "if": {
        this.line(`${keyword} ${this.expr(stmt.condition)}:`, stmt.id);
        this.body(() => this.block(stmt.thenBody));
        const [only] = stmt.elseBody;
        if (stmt.elseBody.length === 1 && only!.kind === "if" && !only!.disabled)
          return this.stmt(only!, "elif");
        if (stmt.elseBody.length) {
          this.line("else:");
          this.body(() => this.block(stmt.elseBody));
        }
        return;
      }
      case "while":
        this.line(`while ${this.expr(stmt.condition)}:`, stmt.id);
        return this.loop(stmt.body);
      case "repeat": {
        this.line(`for _ in range(${this.whole(stmt.times)}):`, stmt.id);
        return this.loop(stmt.body);
      }
      case "forEach":
        this.line(`for ${stmt.item} in ${this.expr(stmt.list)}:`, stmt.id);
        return this.loop(stmt.body, [stmt.item]);
      case "count": {
        const from = this.whole(stmt.from);
        const past = { to: 1, until: 0, down: -1 }[stmt.mode];
        const range = `${from}, ${this.whole(stmt.to, past)}${stmt.mode === "down" ? ", -1" : ""}`;
        this.line(`for ${stmt.item} in range(${range}):`, stmt.id);
        return this.loop(stmt.body, [stmt.item]);
      }
      case "break":
        return this.line("break", stmt.id);
      case "continue":
        if (this.inForever) this.line("await nextFrame()", stmt.id);
        return this.line("continue", stmt.id);
      case "forever":
        this.runtime.add("nextFrame");
        this.line("while True:", stmt.id);
        return this.loop(stmt.body, [], true);
      case "extension": {
        const found = findBlock(stmt.extension, stmt.block);
        if (!found) return this.line(`# ${stmt.extension} isn't added`, stmt.id);
        const call = this.extensionCall(stmt.extension, stmt.block, stmt.fields, stmt.args);
        if (found.block.kind !== "c-block") return this.line(call, stmt.id);
        if (found.block.catch) {
          this.line(`if ${call}:`, stmt.id);
          this.body(() => this.block(stmt.body));
          this.line("else:");
          return this.body(() => this.block(stmt.catchBody ?? []));
        }
        this.line(`with ${call}:`, stmt.id);
        return this.body(() => this.block(stmt.body));
      }
      case "return":
        return this.line(stmt.value ? `return ${this.expr(stmt.value)}` : "return", stmt.id);
      case "clone":
        return this.line(`${this.node(stmt.node ?? SELF)}.clone()`, stmt.id);
      case "deleteClone":
        return this.line(`${this.node(SELF)}.remove()`, stmt.id);
      case "comment":
        stmt.text
          .split("\n")
          .forEach((text, i) => this.line(text ? `# ${text}` : "#", i === 0 ? stmt.id : undefined));
        return;
      case "subscene":
        this.runtime.add("subscenes");
        return this.line(`subscenes.${stmt.action}()`, stmt.id);
      case "switchSubscene":
        this.runtime.add("subscenes");
        return this.line(
          `subscenes.switchTo(${this.expr(stmt.to)}${transitionArg(stmt.transition)})`,
          stmt.id,
        );
      case "playSound": {
        const audio = `${this.node(SELF)}.audio`;
        return this.line(
          stmt.wait
            ? `await ${audio}.playUntilDone(${this.expr(stmt.sound)})`
            : `${audio}.play(${this.expr(stmt.sound)})`,
          stmt.id,
        );
      }
      case "stopSound":
        return this.line(`${this.node(SELF)}.audio.stop(${this.expr(stmt.sound)})`, stmt.id);
      case "spawn":
        this.runtime.add("spawn");
        return this.line(
          `spawn(${this.sceneRef(stmt.scene)}, ${this.expr(stmt.x)}, ${this.expr(stmt.y)}${this.spawnValues(stmt.values)})`,
          stmt.id,
        );
      case "spawnIn":
        this.runtime.add("spawn");
        return this.line(
          `spawn(${this.sceneRef(stmt.scene)}, ${this.node(stmt.node)}${this.spawnValues(stmt.values)})`,
          stmt.id,
        );
      case "changeScene": {
        if (stmt.to) {
          this.runtime.add("loadScene");
          return this.line(
            `loadScene(${this.expr(stmt.to)}${transitionArg(stmt.transition)})`,
            stmt.id,
          );
        }
        const call = this.scene?.pages?.includes(stmt.scene) ? "openPage" : "loadScene";
        this.runtime.add(call);
        return this.line(
          `${call}(${JSON.stringify(stmt.scene)}${transitionArg(stmt.transition)})`,
          stmt.id,
        );
      }
      default:
        return this.line(`# ${(stmt as { kind: string }).kind}`, (stmt as { id?: string }).id);
    }
  }

  private types: Map<string, Type> | undefined;

  private mayBeList(expr: Expr): boolean {
    const type = (this.types ??= this.typesOf()).get(expr.id);
    return (type?.kind === "union" ? type.options : [type]).some((t) => t?.kind === "list");
  }

  private expr(expr: Expr, minPrec: number = P.lowest): string {
    const [text, prec] = this.exprWithPrec(expr);
    return prec < minPrec ? `(${text})` : text;
  }

  private exprWithPrec(expr: Expr): [string, number] {
    switch (expr.kind) {
      case "number":
        return [pyNumber(expr.value), expr.value < 0 ? P.unary : P.postfix];
      case "text":
        return [JSON.stringify(expr.value), P.postfix];
      case "boolean":
        return [expr.value ? "True" : "False", P.postfix];
      case "var":
        return [this.member(expr.name, "fields"), P.postfix];
      case "binary": {
        const { text, prec } = BINARY[expr.op];
        // An empty list is false in Python and true here. A list with something in it is true in both.
        if ((expr.op === "and" || expr.op === "or") && this.mayBeList(expr.left))
          return [`([${this.expr(expr.left)}] ${text} [${this.expr(expr.right)}])[0]`, P.postfix];
        // Comparisons chain in Python (`a < b < c`), so a nested one keeps its brackets.
        const left = this.expr(expr.left, prec === P.compare ? prec + 1 : prec);
        return [`${left} ${text} ${this.expr(expr.right, prec + 1)}`, prec];
      }
      case "unary":
        if (expr.op === "not") return [`not ${this.expr(expr.operand, P.not)}`, P.not];
        return [`-${this.expr(expr.operand, P.unary)}`, P.unary];
      case "conditional": {
        const then = this.expr(expr.then, P.or);
        const condition = this.expr(expr.condition, P.or);
        const otherwise = this.expr(expr.otherwise, P.conditional);
        return [`${then} if ${condition} else ${otherwise}`, P.conditional];
      }
      case "call": {
        const arg: Arg = (i, minPrec) => {
          const value = expr.args[i];
          return value ? this.expr(value, minPrec) : "None";
        };
        const py = PY_BUILTINS[expr.name];
        if (py) {
          if (py.from?.startsWith("import ")) this.modules.add(py.from);
          else if (py.from) this.runtime.add(py.from);
          return [py.print(arg), py.prec ?? P.postfix];
        }
        const builtin = builtins[expr.name];
        if (builtin) {
          this.runtime.add(expr.name);
          const call = `${expr.name}(${this.args(expr.args)})`;
          return builtin.async ? [`await ${call}`, P.await] : [call, P.postfix];
        }
        const call = `${this.member(expr.name, "methods")}(${this.args(expr.args)})`;
        return this.asyncFunctions.has(expr.name) ? [`await ${call}`, P.await] : [call, P.postfix];
      }
      case "new":
        return [`${expr.name}(${this.args(expr.args)})`, P.postfix];
      case "this":
        return ["self", P.postfix];
      case "parent":
        return ["super()", P.postfix];
      case "static":
        return [`${expr.className}.${expr.name}`, P.postfix];
      case "method":
      case "staticCall": {
        const target = expr.kind === "method" ? this.expr(expr.target, P.postfix) : expr.className;
        const call = `${target}.${expr.name}(${this.args(expr.args)})`;
        return this.asyncFunctions.has(methodKey(expr.name))
          ? [`await ${call}`, P.await]
          : [call, P.postfix];
      }
      case "list":
        return [`[${this.args(expr.items)}]`, P.postfix];
      case "record": {
        const fields = expr.fields.map((f) => `${f.name}=${this.expr(f.value)}`).join(", ");
        return [`${expr.name || "dict"}(${fields})`, P.postfix];
      }
      case "field":
        return [`${this.expr(expr.target, P.postfix)}.${expr.name}`, P.postfix];
      case "index":
        return [`${this.expr(expr.target, P.postfix)}[${this.expr(expr.index)}]`, P.postfix];
      case "prop":
        return [`${this.node(expr.node)}.${expr.name}`, P.postfix];
      case "isA":
        this.runtime.add("isPrefabOf");
        return [`isPrefabOf(${this.expr(expr.node)}, ${this.sceneRef(expr.scene)})`, P.postfix];
      case "extension":
        return [this.extensionCall(expr.extension, expr.block, expr.fields, expr.args), P.postfix];
      case "hole":
        return ["...", P.postfix];
      default:
        return ["...", P.postfix];
    }
  }

  private args(args: Expr[]): string {
    return args.map((a) => this.expr(a)).join(", ");
  }

  // Extensions print TypeScript only, so in Python a block reads as a call on its extension's module.
  private extensionCall(extension: string, block: string, fields: ExtensionFields, args: Expr[]) {
    const core = findBlock(extension, block)?.extension.core;
    const module = pyName(extension.split(".").at(-1) || extension);
    if (core) this.runtime.add(block);
    else this.extensions.add(module);
    const params = Object.keys(findBlock(extension, block)?.block.args ?? {});
    const named = [
      ...args.map((arg, i) => {
        const value = this.expr(arg);
        return params[i] ? `${params[i]!.toLowerCase()}=${value}` : value;
      }),
      ...Object.entries(fields).map(
        ([name, value]) =>
          `${name.toLowerCase()}=${typeof value === "number" ? pyNumber(value) : JSON.stringify(value)}`,
      ),
    ];
    return `${core ? block : `${module}.${block}`}(${named.join(", ")})`;
  }

  private sceneRef(scene: string) {
    const type = identifierOf(scene) || "Scene";
    const name = sceneInCode(this.scene, scene, this.usedNodes);
    this.scenes.add(name === type ? type : `${type} as ${name}`);
    return name;
  }

  private param(p: Param): string {
    const value = p.default === undefined ? "" : ` = ${pyDefault(p.default)}`;
    return `${p.name}: ${this.type(p.type)}${value}`;
  }

  private type(type: Type): string {
    switch (type.kind) {
      case "number":
        return "float";
      case "text":
      case "color":
      case "image":
      case "font":
      case "sound":
      case "scene":
      case "store":
        return "str";
      case "boolean":
        return "bool";
      case "void":
        return "None";
      case "list":
        return `list[${this.type(type.element)}]`;
      case "record":
      case "instance":
        return type.name;
      case "union":
        return type.options.map((t) => this.type(t)).join(" | ");
      default:
        this.typing.add("Any");
        return "Any";
    }
  }

  private spawnValues(values: FieldInit[] = []) {
    return values.map((v) => `, ${v.name}=${this.expr(v.value)}`).join("");
  }

  private line(text: string, nodeId?: string) {
    const indent = "    ".repeat(this.depth);
    const note = nodeId && !this.noted.has(nodeId) && this.program.notes?.[nodeId]?.trim();
    if (note) {
      this.noted.add(nodeId);
      for (const part of note.split("\n")) this.out.push(`${indent}# ${part}`.trimEnd());
    }
    this.out.push(indent + text);
    if (!text.startsWith("#") && !text.startsWith("@")) this.statements++;
    if (nodeId) this.lines.set(nodeId, this.out.length);
  }

  // PEP 8: two blank lines between top-level definitions, one inside a class.
  private blank() {
    this.out.push("");
    if (this.depth === 0) this.out.push("");
  }

  /** An indented block; one with nothing but comments in it needs `pass`. */
  private body(write: () => void) {
    this.depth++;
    const before = this.statements;
    write();
    if (this.statements === before) this.line("pass");
    this.depth--;
  }
}

function uniqueName(taken: Set<string>) {
  return (base: string) => {
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base}${n}`;
    taken.add(name);
    return name;
  };
}

function pyNumber(value: number): string {
  if (Number.isNaN(value)) return 'float("nan")';
  if (!Number.isFinite(value)) return value > 0 ? 'float("inf")' : '-float("inf")';
  return String(value);
}

function pyDefault(value: number | string | boolean): string {
  if (typeof value === "boolean") return value ? "True" : "False";
  return typeof value === "number" ? pyNumber(value) : JSON.stringify(value);
}

function collectNames(program: Program): Set<string> {
  const names = new Set<string>();
  for (const body of [program.globals, ...bodiesOf(program)])
    for (const node of walkStmts(body)) {
      if (node.kind === "let") names.add(node.name);
      if (node.kind === "forEach" || node.kind === "count") names.add(node.item);
    }
  for (const fn of program.functions) fn.params.forEach((p) => names.add(p.name));
  return names;
}

const transitionArg = (kind: string | undefined) =>
  kind ? `, transition=${JSON.stringify(kind)}` : "";

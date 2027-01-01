import {
  ASSET_TYPES,
  descriptionOf,
  eventParams,
  FRAME_PARAMS,
  isAssetType,
  modifiersOf,
  SELF,
  withoutDisabled,
  type BinaryOp,
  type ClassDecl,
  type ClassMember,
  type Expr,
  type ExtensionFields,
  type FieldInit,
  type FunctionDecl,
  type LetStmt,
  type Param,
  type Program,
  type SceneInfo,
  type Script,
  type Stmt,
  type Type,
} from "../ast.ts";
import { savedKey, STORE_TYPE, storeKeyPrefix } from "../builtins.ts";
import { bodiesOf, check, methodKey, pauses, walkStmts } from "../check.ts";
import { copyNamed, fromCopies, sceneInCode } from "../copies.ts";
import { codeName, identifierOf, mapNames } from "../names.ts";
import { fillTemplate, findBlock } from "../extensions.ts";
import type { CodeStyle, PrintOptions, PrintResult, ShortIf } from "../language.ts";
import { changedVariable, impliedType, literalType, usedNodes, usesSelf } from "../printing.ts";
import { builtins, PREC } from "./builtins.ts";

type ExtensionUse = {
  id: string;
  extension: string;
  block: string;
  fields: ExtensionFields;
  args: Expr[];
  body: Stmt[];
};

const BINARY: Record<BinaryOp, { text: string; prec: number }> = {
  "+": { text: "+", prec: PREC.additive },
  "-": { text: "-", prec: PREC.additive },
  "*": { text: "*", prec: PREC.multiplicative },
  "/": { text: "/", prec: PREC.multiplicative },
  "%": { text: "%", prec: PREC.multiplicative },
  "&": { text: "&", prec: PREC.bitAnd },
  "|": { text: "|", prec: PREC.bitOr },
  "^": { text: "^", prec: PREC.bitXor },
  "<<": { text: "<<", prec: PREC.shift },
  ">>": { text: ">>", prec: PREC.shift },
  "==": { text: "===", prec: PREC.equality },
  "!=": { text: "!==", prec: PREC.equality },
  "<": { text: "<", prec: PREC.comparison },
  ">": { text: ">", prec: PREC.comparison },
  "<=": { text: "<=", prec: PREC.comparison },
  ">=": { text: ">=", prec: PREC.comparison },
  and: { text: "&&", prec: PREC.and },
  or: { text: "||", prec: PREC.or },
};

const COUNTERS = ["i", "j", "k"];

export function printTypeScript(
  program: Program,
  asyncFunctions: Set<string> = check(program).asyncFunctions,
  scene?: SceneInfo,
  options: PrintOptions = {},
): PrintResult {
  const { code, lines, disabled, inDisabled } = printPieces(
    program,
    asyncFunctions,
    scene,
    options,
  );
  return { code, lines, ...(disabled && { disabled, inDisabled }) };
}

/** What each statement and member printed as, without its indentation, by id. */
export type Pieces = Map<string, { text: string; head?: string }>;

/** Text to use again in place of what would print, for `reformatTypeScript`. */
export interface Kept {
  /** One level of indentation. */
  indent: string;
  /** The imports, when they're the same ones as before. */
  header(printed: string): string[] | undefined;
  /** The text of a statement or member that didn't change. */
  whole(id: string): string[] | undefined;
  /** The text before the body, when only the body changed. */
  head(id: string): string[] | undefined;
  /** How many empty lines were above it, and whether `before` was what came before it. */
  gap(id: string, before: string | undefined): { lines: number; after: boolean } | undefined;
  position(id: string): number | undefined;
  /** How its `if` was laid out, or how the text does it most. */
  shortIf(id: string, jumps: boolean): ShortIf | undefined;
  /** The comments above the script's class as they were, when they didn't change. */
  top(headerKept: boolean): string[] | undefined;
  /** What the text does itself, over the style from Settings. */
  style: Partial<CodeStyle>;
}

export interface PrintedPieces extends PrintResult {
  header: string;
  pieces: Pieces;
}

export function printPieces(
  program: Program,
  asyncFunctions: Set<string>,
  scene?: SceneInfo,
  options: PrintOptions = {},
  kept?: Kept,
): PrintedPieces {
  const code = mapNames(program, codeName);
  const async = new Set([...asyncFunctions].map(codeName));
  return new Printer(code, async, scene, options, kept).run();
}

const PLAIN: CodeStyle = {
  spaceBlocks: false,
  shortIfs: "braces",
  semicolons: true,
  singleQuotes: false,
};
const JUMPS = new Set<Stmt["kind"]>(["return", "break", "continue"]);
/** What can't be an `if`'s whole body without braces. */
const NEEDS_BRACES = new Set<Stmt["kind"]>([
  "let",
  "comment",
  "extension",
  "if",
  "while",
  "repeat",
  "forEach",
  "count",
  "forever",
]);
const LINE_WIDTH = 100;

/** Whether it has code inside, so it stands apart from what's around it. */
const holdsCode = (stmt: Stmt | undefined) =>
  !!stmt &&
  (["if", "while", "repeat", "forEach", "count", "forever"].includes(stmt.kind) ||
    (stmt.kind === "extension" && findBlock(stmt.extension, stmt.block)?.block.kind === "c-block"));

/** Whether an empty line goes between two statements. A comment stays on what it's above. */
function spacedApart(body: Stmt[], at: number) {
  const before = body[at - 1];
  if (!before || before.kind === "comment") return false;
  return holdsCode(before) || holdsCode(body.slice(at).find((s) => s.kind !== "comment"));
}

interface Item {
  id?: string;
  /** Items next to each other with the same one have no empty line between them. */
  tight?: string;
  write: () => void;
}

/** One expression as the script would print it, like `this.score > 3`. */
export function printExpression(
  expr: Expr,
  program: Program,
  asyncFunctions: Set<string>,
  scene?: SceneInfo,
  options: PrintOptions = {},
): string {
  const code = mapNames(program, codeName);
  const async = new Set([...asyncFunctions].map(codeName));
  return new Printer(code, async, scene, options).expression(mapNames(expr, codeName));
}

export function printType(type: Type): string {
  switch (type.kind) {
    case "number":
      return "number";
    case "text":
    case "color":
      return "string";
    case "image":
    case "font":
    case "sound":
    case "scene":
      return ASSET_TYPES[type.kind];
    case "boolean":
      return "boolean";
    case "void":
      return "void";
    case "list": {
      const element = printType(type.element);
      return type.element.kind === "union" ? `(${element})[]` : `${element}[]`;
    }
    case "record":
    case "instance":
      return type.name;
    case "any":
      return "any";
    case "union":
      return type.options.map(printType).join(" | ");
    case "store":
      return "string";
  }
}

const commentLines = (text: string) => text.split("\n").map((line) => `// ${line}`.trimEnd());

class Printer {
  private readonly out: string[] = [];
  private readonly lines = new Map<string, number>();
  private readonly noted = new Set<string>();
  private imports = new Set<string>();
  private libraries = new Map<string, Set<string>>();
  private readonly disabled: string[][] = [];
  private readonly inDisabled: string[][][] = [];
  /** Where each statement in the disabled block being printed is in the output. */
  private inside: [from: number, to: number][] = [];
  private readonly extNames = new Map<string, Record<string, string>>();
  private readonly usedNames: Set<string>;
  private readonly usedNodes: Set<string>;
  private depth = 0;
  private repeatDepth = 0;
  /** Set while printing the script's own class, whose variables and functions are members. */
  private members: { fields: Set<string>; methods: Set<string> } | null = null;
  private locals: Set<string>[] = [];
  private readonly savedNames: Set<string>;
  private readonly pieces: Pieces = new Map();
  /** The statement or member being printed. */
  private piece: { id: string; from: number; head?: string } | null = null;
  /** Where the last body started. */
  private bodyFrom = 0;
  /** Set in a disabled block, which has to print the same way each time to be read back. */
  private commented = false;

  constructor(
    private readonly program: Program,
    private readonly asyncFunctions: Set<string>,
    private readonly scene?: SceneInfo,
    private readonly options: PrintOptions = {},
    private readonly kept?: Kept,
  ) {
    this.usedNames = collectNames(program);
    this.usedNodes = usedNodes(program);
    this.savedNames = new Set(program.globals.filter((g) => g.saved).map((g) => g.name));
  }

  private named(type: Type): Type {
    if (type.kind === "list") return { ...type, element: this.named(type.element) };
    if (type.kind !== "instance" || this.program.classes?.some((c) => c.name === type.name))
      return type;
    return copyNamed(this.scene, type.name)
      ? { ...type, name: sceneInCode(this.scene, type.name, this.usedNodes) }
      : type;
  }

  private type(type: Type): string {
    const noteNames = (t: Type): void => {
      if (isAssetType(t)) this.imports.add(`type ${ASSET_TYPES[t.kind]}`);
      else if (t.kind === "list") noteNames(t.element);
      else if (t.kind === "union") t.options.forEach(noteNames);
    };
    noteNames(type);
    return printType(this.named(type));
  }

  private params(params: Param[]): string {
    return printParams(params, (type) => this.type(type));
  }

  private get asClass() {
    const { className } = this.options;
    if (!className || !this.scene?.self || !this.scene.game) return undefined;
    const type = this.scene.nodes[this.scene.self]?.type ?? "Node";
    return { name: className === type ? `${className}Script` : className, extends: type };
  }

  private member(name: string, kind: "fields" | "methods"): string {
    if (this.locals.some((scope) => scope.has(name))) return name;
    if (!this.members?.[kind].has(name)) return name;
    const global = kind === "fields" && this.program.globals.find((g) => g.name === name);
    if (global && this.isStatic(global)) return `${this.asClass!.name}.${name}`;
    return `this.${name}`;
  }

  private isStatic(global: LetStmt) {
    return !!global.static || !!this.scene?.singleton;
  }

  private node(name: string): string {
    if (this.members && (name === SELF || name === this.scene?.self)) return "this";
    if (name !== SELF) this.importNode(name);
    return name;
  }

  // The scene's nodes come from "../scene" and an Autoload from its own file, so the script compiles on its own.
  private importNode(name: string) {
    const info = this.scene?.nodes[name];
    if (this.asClass && (name === this.scene?.self || name === this.asClass.name)) return;
    if (info || this.scene?.hidden?.[name]) this.use(info?.module ?? "./scene", name);
  }

  private scoped(names: string[], body: () => void) {
    this.locals.push(new Set(names));
    body();
    this.locals.pop();
  }

  private get style(): CodeStyle {
    return this.commented ? PLAIN : { ...PLAIN, ...this.options.style, ...this.kept?.style };
  }

  /** Prints a statement or member, or puts its old text back when it's still the same. */
  private unit(id: string, write: () => void, disabled = false) {
    if (this.commented) return write();
    const outer = this.piece;
    const piece: NonNullable<Printer["piece"]> = { id, from: this.out.length };
    this.piece = piece;
    write();
    this.piece = outer;
    this.pieces.set(id, { text: this.since(piece.from), head: piece.head });
    const whole = disabled ? undefined : this.kept?.whole(id);
    if (whole) this.replace(piece.from, whole);
  }

  private since(from: number) {
    const indent = this.indent.length;
    return this.out
      .slice(from)
      .map((line) => line.slice(indent))
      .join("\n");
  }

  private replace(from: number, lines: string[]) {
    this.out.length = from;
    for (const line of lines) this.out.push(line && this.indent + line);
  }

  /** Empty lines above a statement or member: as many as it had, or `usual` when it's new there. */
  private space(id: string | undefined, before: string | undefined, usual: number) {
    const had = !this.commented && id !== undefined ? this.kept?.gap(id, before) : undefined;
    const lines = had ? (had.after ? had.lines : Math.max(had.lines, usual)) : usual;
    for (let i = 0; i < lines; i++) this.blank();
  }

  private items(items: Item[]) {
    let before: Item | undefined;
    for (const item of this.inOldOrder(items)) {
      const from = this.out.length;
      if (before) this.space(item.id, before.id, item.tight && item.tight === before.tight ? 0 : 1);
      const start = this.out.length;
      const { id } = item;
      if (id === undefined) item.write();
      else
        this.unit(id, () => {
          if (this.comments(id)) this.blank();
          item.write();
        });
      if (this.out.length === start) this.out.length = from;
      else before = item;
    }
  }

  /** New ones go after what they'd print after. */
  private inOldOrder(items: Item[]): Item[] {
    const { kept } = this;
    if (!kept) return items;
    const position = (item: Item) => (item.id === undefined ? undefined : kept.position(item.id));
    const out = items
      .filter((item) => position(item) !== undefined)
      .sort((a, b) => position(a)! - position(b)!);
    items.forEach((item, i) => {
      if (position(item) === undefined) out.splice(i ? out.indexOf(items[i - 1]!) + 1 : 0, 0, item);
    });
    return out;
  }

  run(): PrintedPieces {
    const { records, globals, functions, scripts } = this.program;
    const items: Item[] = [];

    for (const record of records)
      items.push({
        id: record.id,
        write: () => {
          this.line(`type ${record.name} = {`, record.id);
          this.indented(() => {
            for (const field of record.fields)
              this.line(`${field.name}: ${this.type(field.type)};`);
          });
          this.line("};");
        },
      });

    const asClass = this.asClass;
    if (!asClass && usesSelf(this.program)) {
      this.imports.add("currentNode");
      const type = this.scene?.self && this.scene.nodes[this.scene.self]?.type;
      if (type) this.imports.add(type);
      items.push({
        write: () => this.line(`const self = currentNode${type ? `<${type}>` : ""}();`),
      });
    }

    // A store is the keys in localStorage that start with its name.
    const stores = this.program.stores ?? [];
    const taken = [...this.program.records, ...(this.program.classes ?? [])].some(
      (decl) => decl.name === STORE_TYPE,
    );
    for (const store of stores)
      items.push({
        id: store.id,
        tight: "store",
        write: () => {
          let type = "";
          if (store.value.kind !== "any" && !taken) {
            this.imports.add(`type ${STORE_TYPE}`);
            type = `: ${STORE_TYPE}<${this.type(store.value)}>`;
          }
          const key = JSON.stringify(storeKeyPrefix(store.name));
          this.line(`const ${store.name}${type} = ${key};`, store.id);
        },
      });

    for (const decl of this.program.classes ?? [])
      items.push({ id: decl.id, write: () => this.class(decl) });

    if (!asClass)
      for (const global of globals)
        items.push({ id: global.id, tight: "global", write: () => this.stmt(global) });

    const uses: ExtensionUse[] = [
      ...bodiesOf(this.program)
        .flatMap((body) => [...walkStmts(body)])
        .flatMap((node) =>
          node.kind === "extension" ? [{ ...node, body: "body" in node ? node.body : [] }] : [],
        ),
      ...scripts.flatMap((s) =>
        s.event.kind === "extension" ? [{ id: s.id, ...s.event, args: [], body: s.body }] : [],
      ),
    ];
    const setups: string[] = [];
    const live = new Set(
      bodiesOf(withoutDisabled(this.program)).flatMap((body) =>
        [...walkStmts(body)].map((n) => n.id),
      ),
    );
    for (const { id, disabled } of scripts) if (!disabled) live.add(id);
    for (const use of uses) {
      const found = findBlock(use.extension, use.block);
      if (!found) continue;
      const { print } = found.block;
      if (live.has(use.id))
        for (const name of print.imports ?? []) this.use(found.extension.module, name);
      const names: Record<string, string> = {};
      const templates = [print.setup, print.code, print.open, print.middle, print.close].join(" ");
      for (const [, name] of templates.matchAll(/\{\$([A-Za-z]+)\}/g))
        names[name!] ??= this.freshName(name!);
      this.extNames.set(use.id, names);
      if (print.setup && live.has(use.id)) setups.push(this.fill(print.setup, use));
    }
    items.push({ write: () => setups.forEach((setup) => this.line(setup)) });

    if (asClass) items.push({ write: () => this.scriptClass(asClass) });
    else {
      for (const fn of functions) items.push({ id: fn.id, write: () => this.function(fn) });
      for (const script of scripts)
        items.push({
          id: script.id,
          write: () => this.whole(script, () => this.topScript(script)),
        });
    }
    items.push({ write: () => this.comments("bottom") });
    this.items(items);
    return this.finish();
  }

  /** An event, as a comment when it's turned off. */
  private whole(script: Script, write: () => void) {
    if (script.disabled) this.commentOut(write);
    else write();
  }

  private topScript(script: Script) {
    const { event } = script;
    this.blockNote(script.id);
    if (event.kind === "started") {
      this.imports.add("onStart");
      this.line("onStart(async () => {", script.id);
    } else if (event.kind === "cloned") {
      this.imports.add("onClone");
      this.line("onClone(async () => {", script.id);
    } else if (event.kind === "frame") {
      this.imports.add("onFrame");
      const isAsync = pauses(script.body, this.asyncFunctions) ? "async " : "";
      this.line(`onFrame(${isAsync}(${this.params(FRAME_PARAMS)}) => {`, script.id);
    } else if (event.kind === "key") {
      const on = event.up ? "onKeyUp" : "onKey";
      this.imports.add(on);
      const isAsync = pauses(script.body, this.asyncFunctions) ? "async " : "";
      this.line(`${on}(${JSON.stringify(event.key)}, ${isAsync}() => {`, script.id);
    } else if (event.kind === "extension") {
      const found = findBlock(event.extension, event.block);
      const use = { id: script.id, ...event, args: [], body: script.body };
      this.line(found ? this.fill(found.block.print.open ?? "", use) : "{", script.id);
      this.indented(() => this.block(script.body));
      this.line(found ? this.fill(found.block.print.close ?? "", use) : "}");
      return;
    } else if (event.kind === "signal") {
      const params = event.params.map((p) => `${p.name}: ${this.type(p.type)}`).join(", ");
      const isAsync = pauses(script.body, this.asyncFunctions) ? "async " : "";
      const filter = event.filter === undefined ? "" : `${JSON.stringify(event.filter)}, `;
      this.line(
        `${fromCopies(event) ? this.sceneRef(event.node) : this.node(event.node)}.${event.signal}.listen(${filter}${isAsync}(${params}) => {`,
        script.id,
      );
    } else {
      this.imports.add("subscenes");
      const isAsync = pauses(script.body, this.asyncFunctions) ? "async " : "";
      this.line(`subscenes.started.listen(${isAsync}() => {`, script.id);
    }
    this.indented(() => this.block(script.body));
    this.line("});");
  }

  private finish(): PrintedPieces {
    while (this.out[this.out.length - 1] === "") this.out.pop();

    const header: string[] = [];
    const modules = [...this.libraries].sort(([a], [b]) => a.localeCompare(b));
    if (this.imports.size) modules.unshift(["@sprocket/runtime", this.imports]);
    for (const [module, names] of modules) {
      const sorted = [...names].sort((a, b) =>
        a.replace("type ", "") < b.replace("type ", "") ? -1 : 1,
      );
      const line = `import { ${sorted.join(", ")} } from "${module}";`;
      if (line.length <= 100) header.push(line);
      else header.push("import {", ...sorted.map((name) => `  ${name},`), `} from "${module}";`);
    }
    if (this.scene?.server) header.unshift('"use server";', "");
    const printed = header.join("\n");
    const typed = this.kept?.header(printed) ?? header.map((line) => this.punctuated(line));
    header.splice(0, header.length, ...typed);
    const top = this.program.comments?.top;
    const before = top && this.kept?.top(!!this.kept.header(printed));
    if (before) header.push(...before);
    else {
      if (header.length && header.at(-1) !== "") header.push("");
      if (top) header.push(...commentLines(top), "");
    }
    for (const [id, line] of this.lines) this.lines.set(id, line + header.length);
    return {
      code: [...header, ...this.out].join("\n") + "\n",
      lines: this.lines,
      ...(this.disabled.length && { disabled: this.disabled, inDisabled: this.inDisabled }),
      header: printed,
      pieces: this.pieces,
    };
  }

  expression(expr: Expr) {
    if (this.asClass) this.members = this.ownMembers();
    return this.expr(expr);
  }

  private ownMembers() {
    const { globals, functions } = this.program;
    return {
      fields: new Set(globals.map((g) => g.name)),
      methods: new Set(functions.map((f) => f.name)),
    };
  }

  private scriptClass(decl: { name: string; extends: string }) {
    const { globals, functions, scripts } = this.program;
    this.imports.add(decl.extends);
    this.members = this.ownMembers();
    const taken = new Set([...this.members.fields, ...this.members.methods]);
    const methodName = (base: string) => {
      let name = base;
      for (let n = 2; taken.has(name); n++) name = `${base}${n}`;
      taken.add(name);
      return name;
    };
    this.line(`export default class ${decl.name} extends ${decl.extends} {`);
    this.indented(() => {
      const items: Item[] = globals.map((global) => ({
        id: global.id,
        tight: "field",
        write: () => this.field(global),
      }));
      const hats = scripts.filter((s) => s.event.kind === "extension");
      const saved = globals.filter((g) => g.saved);
      if (hats.length || saved.length) {
        items.push({
          write: () => {
            this.line("constructor() {");
            this.indented(() => {
              this.line("super();");
              for (const global of saved) this.loadSaved(global);
              for (const script of hats) {
                const { event } = script;
                if (event.kind !== "extension") continue;
                this.whole(script, () => {
                  const found = findBlock(event.extension, event.block);
                  const use = { id: script.id, ...event, args: [], body: script.body };
                  this.line(found ? this.fill(found.block.print.open ?? "", use) : "{", script.id);
                  this.indented(() => this.scoped([], () => this.block(script.body)));
                  this.line(found ? this.fill(found.block.print.close ?? "", use) : "}");
                });
              }
            });
            this.line("}");
          },
        });
      }
      for (const fn of functions)
        items.push({ id: fn.id, write: () => this.function(fn, "private", fn.name) });
      for (const script of scripts) {
        const { event } = script;
        if (event.kind === "extension") continue;
        const decorated = this.out.length;
        const { imports, libraries } = this;
        if (script.disabled) this.withoutImports();
        let name: string;
        if (event.kind === "started") name = methodName("start");
        else if (event.kind === "cloned") name = methodName("startAsClone");
        else if (event.kind === "frame") name = methodName("update");
        else if (event.kind === "key") {
          const on = event.up ? "onKeyUp" : "onKey";
          this.imports.add(on);
          this.line(`@${on}(${JSON.stringify(event.key)})`);
          name = methodName(`on${identifierOf(event.key)}Key${event.up ? "Up" : ""}`);
        } else if (event.kind === "signal") {
          this.imports.add("on");
          const from = fromCopies(event) ? this.sceneRef(event.node) : event.node;
          if (!fromCopies(event)) this.importNode(event.node);
          const filter = event.filter === undefined ? "" : `, ${JSON.stringify(event.filter)}`;
          this.line(`@on(${from}.${event.signal}${filter})`);
          name = methodName(`on${identifierOf(event.node)}${identifierOf(event.signal)}`);
        } else {
          this.imports.add("on");
          this.imports.add("subscenes");
          this.line("@on(subscenes.started)");
          name = methodName("onSubsceneStart");
        }
        // Named in this order, then maybe printed in the text's.
        const decorators = this.out.splice(decorated);
        Object.assign(this, { imports, libraries });
        const write = () => {
          this.blockNote(script.id);
          this.out.push(...decorators);
          const params = eventParams(event);
          const isAsync = pauses(script.body, this.asyncFunctions) ? "async " : "";
          this.line(`private ${isAsync}${name}(${this.params(params)}) {`, script.id);
          this.indented(() =>
            this.scoped(
              params.map((p) => p.name),
              () => this.block(script.body),
            ),
          );
          this.line("}");
        };
        items.push({ id: script.id, write: () => this.whole(script, write) });
      }
      items.push({ write: () => this.comments("end") });
      this.items(items);
    });
    this.line("}");
    this.members = null;
  }

  private field(global: LetStmt) {
    const access = `${global.public ? "public" : "private"}${this.isStatic(global) ? " static" : ""}`;
    const type = global.type ?? impliedType(global.value);
    const annotation = type ? `: ${this.type(type)}` : "";
    const value = global.value.kind === "hole" ? "" : ` = ${this.expr(global.value)}`;
    this.line(`${access} ${global.name}${annotation}${value};`, global.id);
  }

  private savedKey(name: string) {
    const storage = this.program.globals.find((g) => g.name === name)?.storage;
    return JSON.stringify(savedKey(name, this.options.className, storage));
  }

  /** Reads a saved variable's value back, if one of the right kind was saved. */
  private loadSaved(stmt: LetStmt) {
    let temp = `saved${identifierOf(stmt.name)}`;
    for (let n = 2; this.usedNames.has(temp) || this.members?.fields.has(temp); n++)
      temp = `saved${identifierOf(stmt.name)}${n}`;
    this.line(
      `const ${temp} = JSON.parse(localStorage.getItem(${this.savedKey(stmt.name)}) ?? "null");`,
    );
    const type = stmt.type ?? impliedType(stmt.value) ?? literalType(stmt.value);
    this.line(`if (${kindCheck(temp, type)}) ${this.member(stmt.name, "fields")} = ${temp};`);
  }

  /** After a block that changes a saved variable, the line that saves it, as the runtime does. */
  private saveAfter(stmt: Stmt) {
    const name = changedVariable(stmt);
    if (!name || !this.savedNames.has(name) || this.locals.some((scope) => scope.has(name))) return;
    const value = this.member(name, "fields");
    this.line(`localStorage.setItem(${this.savedKey(name)}, JSON.stringify(${value}));`);
  }

  private function(fn: FunctionDecl, modifiers?: string, asyncKey?: string) {
    const key = asyncKey ?? (modifiers === undefined ? fn.name : methodKey(fn.name));
    const isAsync = this.asyncFunctions.has(key) || pauses(fn.body, this.asyncFunctions);
    const returns = isAsync ? `Promise<${this.type(fn.returns)}>` : this.type(fn.returns);
    const head = `${modifiers === undefined ? "" : `${modifiers} `}${isAsync ? "async " : ""}${modifiers === undefined ? "function " : ""}`;
    const description = descriptionOf(fn.body);
    if (description) this.docComment(description, fn.body[0]!.id);
    this.blockNote(fn.id);
    this.line(`${head}${fn.name}(${this.params(fn.params)}): ${returns} {`, fn.id);
    const body = description ? fn.body.slice(1) : fn.body;
    this.indented(() =>
      this.scoped(
        fn.params.map((p) => p.name),
        () => this.block(body),
      ),
    );
    this.line("}");
  }

  private docComment(text: string, id: string) {
    const lines = text.split("\n");
    if (lines.length === 1) return this.line(`/** ${text} */`, id);
    this.line("/**", id);
    for (const line of lines) this.line(line ? ` * ${line}` : " *");
    this.line(" */");
  }

  private class(decl: ClassDecl) {
    const abstract = decl.abstract ? "abstract " : "";
    const parent = decl.extends ? ` extends ${decl.extends}` : "";
    this.line(`${abstract}class ${decl.name}${parent} {`, decl.id);
    this.indented(() => {
      const write = (member: ClassMember) => {
        if (member.kind === "field") {
          const value = member.value ? ` = ${this.expr(member.value)}` : "";
          this.line(
            `${modifiersOf(member)} ${member.name}: ${this.type(member.type)}${value};`,
            member.id,
          );
        } else if (member.kind === "constructor") {
          this.blockNote(member.id);
          this.line(`constructor(${this.params(member.params)}) {`, member.id);
          this.indented(() => this.block(member.body));
          this.line("}");
        } else if (member.abstract) {
          const type = this.type(member.returns);
          const returns = this.asyncFunctions.has(methodKey(member.name))
            ? `Promise<${type}>`
            : type;
          this.blockNote(member.id);
          this.line(
            `${modifiersOf(member)} ${member.name}(${this.params(member.params)}): ${returns};`,
            member.id,
          );
        } else {
          this.function(member, modifiersOf(member));
        }
      };
      this.items([
        ...decl.members.map((member) => ({
          id: member.id,
          ...(member.kind === "field" && { tight: "field" }),
          write: () => write(member),
        })),
        { write: () => this.comments(`end:${decl.id}`) },
      ]);
    });
    this.line("}");
  }

  private block(body: Stmt[], names: string[] = []) {
    const { piece } = this;
    if (piece && !this.commented && piece.head === undefined) {
      this.depth--;
      piece.head = this.since(piece.from);
      const head = this.kept?.head(piece.id);
      if (head) this.replace(piece.from, head);
      this.depth++;
    }
    this.bodyFrom = this.out.length;
    this.scoped(names, () => {
      body.forEach((stmt, i) => {
        const write = () => {
          const from = this.out.length;
          this.stmt(stmt);
          this.saveAfter(stmt);
          if (this.commented) this.inside.push([from, this.out.length]);
        };
        const { spaceBlocks } = this.style;
        if (i) this.space(stmt.id, body[i - 1]!.id, spaceBlocks && spacedApart(body, i) ? 1 : 0);
        this.unit(stmt.id, () => (stmt.disabled ? this.commentOut(write) : write()), stmt.disabled);
      });
      const last = body.at(-1);
      if (last) this.comments(`after:${last.id}`);
    });
  }

  private commentOut(write: () => void) {
    const from = this.out.length;
    const { imports, libraries } = this;
    this.withoutImports();
    const outer = this.commented;
    this.commented = true;
    this.scoped([], write);
    this.commented = outer;
    this.imports = imports;
    this.libraries = libraries;
    const indent = this.indent.length;
    for (let i = from; i < this.out.length; i++)
      this.out[i] = `${this.out[i]!.slice(0, indent)}// ${this.out[i]!.slice(indent)}`;
    const linesIn = (start: number, end: number) =>
      this.out.slice(start, end).map((line) => line.trim());
    this.disabled.push(linesIn(from, this.out.length));
    this.inDisabled.push(
      outer ? [] : this.inside.filter(([at]) => at > from).map(([at, end]) => linesIn(at, end)),
    );
    if (!outer) this.inside = [];
  }

  /** Drops the imports of what prints from here on, for code that's only a comment. */
  private withoutImports() {
    this.imports = new Set();
    this.libraries = new Map();
  }

  /** Prints the comments kept for a place, and says whether there were any. */
  private comments(place: string) {
    const text = this.program.comments?.[place];
    if (!text) return false;
    for (const line of commentLines(text)) this.out.push(this.indent + line);
    return true;
  }

  /** An event's or function's note goes in a block comment, which text above it can't be mistaken for. */
  private blockNote(id: string) {
    const note = !this.noted.has(id) && this.program.notes?.[id]?.trim();
    if (!note) return;
    this.noted.add(id);
    const lines = note.replaceAll("*/", "* /").split("\n");
    if (lines.length === 1 && note !== "empty")
      return void this.out.push(`${this.indent}/* ${lines[0]} */`);
    for (const line of ["/*", ...lines.map((l) => ` * ${l}`.trimEnd()), " */"])
      this.out.push(this.indent + line);
  }

  private loop(body: Stmt[], names: string[] = [], forever = false) {
    const outer = this.inForever;
    this.inForever = forever;
    this.indented(() => {
      this.block(body, names);
      if (forever) this.line("await nextFrame();");
    });
    this.inForever = outer;
  }

  private stmt(stmt: Stmt, prefix = ""): void {
    switch (stmt.kind) {
      case "let": {
        this.locals.at(-1)?.add(stmt.name);
        const type = stmt.type ?? impliedType(stmt.value);
        const annotation = type ? `: ${this.type(type)}` : "";
        if (stmt.value.kind === "hole") this.line(`let ${stmt.name}${annotation};`, stmt.id);
        else this.line(`let ${stmt.name}${annotation} = ${this.expr(stmt.value)};`, stmt.id);
        if (stmt.saved) this.loadSaved(stmt);
        return;
      }
      case "set":
        return this.line(
          `${this.member(stmt.name, "fields")} = ${this.expr(stmt.value)};`,
          stmt.id,
        );
      case "setField":
        return this.line(
          `${this.expr(stmt.target, PREC.postfix)}.${stmt.name} = ${this.expr(stmt.value)};`,
          stmt.id,
        );
      case "setIndex":
        return this.line(
          `${this.expr(stmt.target, PREC.postfix)}[${this.expr(stmt.index)}] = ${this.expr(stmt.value)};`,
          stmt.id,
        );
      case "setProp":
        return this.line(
          `${this.node(stmt.node)}.${stmt.name} = ${this.expr(stmt.value)};`,
          stmt.id,
        );
      case "nodeCall":
        return this.line(
          `${this.node(stmt.node)}.${stmt.name}(${this.args(stmt.args ?? [])});`,
          stmt.id,
        );
      case "tween": {
        this.imports.add("tween");
        const dot = stmt.name.lastIndexOf(".");
        const [vector, field] = dot > 0 ? [stmt.name.slice(0, dot), stmt.name.slice(dot + 1)] : [];
        const target = vector ? `${this.node(stmt.node)}.${vector}` : this.node(stmt.node);
        const to = `{ ${field ?? stmt.name}: ${this.expr(stmt.to)} }`;
        const call = `tween(${target}, ${to}, ${this.expr(stmt.seconds)}, ${JSON.stringify(stmt.ease)})`;
        return this.line(`${stmt.wait ? "await " : ""}${call};`, stmt.id);
      }
      case "setStatic":
        return this.line(`${stmt.className}.${stmt.name} = ${this.expr(stmt.value)};`, stmt.id);
      case "super":
        return this.line(`super(${this.args(stmt.args)});`, stmt.id);
      case "expr":
        return this.line(`${this.expr(stmt.expr)};`, stmt.id);
      case "if": {
        this.line(`${prefix}if (${this.expr(stmt.condition)}) {`, stmt.id);
        const at = this.out.length - 1;
        this.indented(() => this.block(stmt.thenBody));
        if (!prefix && this.shorten(stmt, at)) return;
        const [only] = stmt.elseBody;
        // A comment just above `} else if` reads back as that `if`'s note, so then `else { if … }`.
        const last = stmt.thenBody.at(-1);
        const endsInComment = last?.kind === "comment" || last?.disabled;
        const elseIf = stmt.elseBody.length === 1 && only!.kind === "if" && !only!.disabled;
        if (elseIf && !endsInComment) {
          return this.stmt(only!, "} else ");
        }
        if (stmt.elseBody.length) {
          this.line("} else {");
          this.indented(() => this.block(stmt.elseBody));
        }
        return this.line("}");
      }
      case "while":
        this.line(`while (${this.expr(stmt.condition)}) {`, stmt.id);
        this.loop(stmt.body);
        return this.line("}");
      case "repeat": {
        const counter = this.counterName();
        this.line(
          `for (let ${counter} = 0; ${counter} < ${this.expr(stmt.times, PREC.comparison + 1)}; ${counter}++) {`,
          stmt.id,
        );
        this.repeatDepth++;
        this.loop(stmt.body);
        this.repeatDepth--;
        return this.line("}");
      }
      case "forEach":
        this.line(`for (const ${stmt.item} of ${this.expr(stmt.list)}) {`, stmt.id);
        this.loop(stmt.body, [stmt.item]);
        return this.line("}");
      case "count": {
        const { item, mode } = stmt;
        const test = { to: "<=", until: "<", down: ">=" }[mode];
        const to = this.expr(stmt.to, PREC.comparison + 1);
        this.line(
          `for (let ${item} = ${this.expr(stmt.from)}; ${item} ${test} ${to}; ${item}${mode === "down" ? "--" : "++"}) {`,
          stmt.id,
        );
        this.loop(stmt.body, [item]);
        return this.line("}");
      }
      case "break":
        return this.line("break;", stmt.id);
      case "continue":
        // `continue` skips the `await nextFrame()` that ends a "forever".
        if (this.inForever) this.line("await nextFrame();", stmt.id);
        return this.line("continue;", stmt.id);
      case "forever":
        this.imports.add("nextFrame");
        this.line("while (true) {", stmt.id);
        this.loop(stmt.body, [], true);
        return this.line("}");
      case "extension": {
        const found = findBlock(stmt.extension, stmt.block);
        if (!found) return this.line(`/* ${stmt.extension} isn't added */`, stmt.id);
        const { print, kind } = found.block;
        if (kind !== "c-block") {
          const code = this.fill(print.code ?? "", stmt);
          return this.line(code.endsWith(";") ? code : `${code};`, stmt.id);
        }
        this.line(this.fill(print.open ?? "", stmt), stmt.id);
        this.indented(() => this.block(stmt.body));
        if (found.block.catch) {
          this.line(this.fill(print.middle ?? "", stmt));
          this.indented(() => this.block(stmt.catchBody ?? []));
        }
        return this.line(this.fill(print.close ?? "", stmt));
      }
      case "return":
        return this.line(stmt.value ? `return ${this.expr(stmt.value)};` : "return;", stmt.id);
      case "clone":
        return this.line(`${this.node(stmt.node ?? SELF)}.clone();`, stmt.id);
      case "deleteClone":
        return this.line(`${this.node(SELF)}.remove();`, stmt.id);
      case "comment": {
        const lines = stmt.text.split("\n");
        lines.forEach((text, i) =>
          this.line(text ? `// ${text}` : "//", i === 0 ? stmt.id : undefined),
        );
        return;
      }
      case "subscene":
        this.imports.add("subscenes");
        return this.line(`subscenes.${stmt.action}();`, stmt.id);
      case "switchSubscene":
        this.imports.add("subscenes");
        return this.line(
          `subscenes.switchTo(${this.expr(stmt.to)}${transitionArg(stmt.transition)});`,
          stmt.id,
        );
      case "playSound": {
        const audio = `${this.node(SELF)}.audio`;
        return this.line(
          stmt.wait
            ? `await ${audio}.playUntilDone(${this.expr(stmt.sound)});`
            : `${audio}.play(${this.expr(stmt.sound)});`,
          stmt.id,
        );
      }
      case "stopSound":
        return this.line(`${this.node(SELF)}.audio.stop(${this.expr(stmt.sound)});`, stmt.id);
      case "spawn":
        this.imports.add("spawn");
        return this.line(
          `spawn(${this.sceneRef(stmt.scene)}, ${this.expr(stmt.x)}, ${this.expr(stmt.y)}${this.spawnValues(stmt.values)});`,
          stmt.id,
        );
      case "spawnIn":
        this.imports.add("spawn");
        return this.line(
          `spawn(${this.sceneRef(stmt.scene)}, ${this.node(stmt.node)}${this.spawnValues(stmt.values)});`,
          stmt.id,
        );
      case "changeScene": {
        if (stmt.to) {
          this.imports.add("loadScene");
          return this.line(
            `loadScene(${this.expr(stmt.to)}${transitionArg(stmt.transition)});`,
            stmt.id,
          );
        }
        const call = this.scene?.pages?.includes(stmt.scene) ? "openPage" : "loadScene";
        this.imports.add(call);
        return this.line(
          `${call}(${JSON.stringify(stmt.scene)}${transitionArg(stmt.transition)});`,
          stmt.id,
        );
      }
    }
  }

  /** Takes the braces off an `if` that does one thing, when its style says so. `at` is its line. */
  private shorten(stmt: Stmt & { kind: "if" }, at: number) {
    const [only] = stmt.thenBody;
    if (stmt.thenBody.length !== 1 || stmt.elseBody.length || !only || only.disabled) return false;
    if (NEEDS_BRACES.has(only.kind) || this.out.length !== at + 2 || this.bodyFrom !== at + 1)
      return false;
    const jumps = JUMPS.has(only.kind);
    const { shortIfs } = this.style;
    const usual = shortIfs === "mixed" ? (jumps ? "sameLine" : "nextLine") : shortIfs;
    const layout = (!this.commented && this.kept?.shortIf(stmt.id, jumps)) || usual;
    if (layout === "braces") return false;
    const head = this.out[at]!.replace(/ ?\{$/, "");
    const line = `${head} ${this.out[at + 1]!.trim()}`;
    if (layout === "sameLine" && line.length <= LINE_WIDTH) {
      this.out.splice(at, 2, line);
      this.lines.set(only.id, at + 1);
    } else this.out[at] = head;
    return true;
  }

  private expr(expr: Expr, minPrec: number = PREC.lowest): string {
    const [text, prec] = this.exprWithPrec(expr);
    return prec < minPrec ? `(${text})` : text;
  }

  private exprWithPrec(expr: Expr): [string, number] {
    switch (expr.kind) {
      case "number":
        return Object.is(expr.value, -0)
          ? ["-0", PREC.unary]
          : [String(expr.value), expr.value < 0 ? PREC.unary : PREC.postfix];
      case "text":
        return [JSON.stringify(expr.value), PREC.postfix];
      case "boolean":
        return [String(expr.value), PREC.postfix];
      case "var":
        return [this.member(expr.name, "fields"), PREC.postfix];
      case "binary": {
        const { text, prec } = BINARY[expr.op];
        return [`${this.expr(expr.left, prec)} ${text} ${this.expr(expr.right, prec + 1)}`, prec];
      }
      case "unary": {
        let operand = this.expr(expr.operand, PREC.unary);
        if (operand.startsWith("-")) operand = `(${operand})`;
        return [`${expr.op === "not" ? "!" : "-"}${operand}`, PREC.unary];
      }
      case "conditional": {
        const condition = this.expr(expr.condition, PREC.or);
        const then = this.expr(expr.then, PREC.lowest);
        return [`${condition} ? ${then} : ${this.expr(expr.otherwise, PREC.lowest)}`, PREC.lowest];
      }
      case "call": {
        const builtin = builtins[expr.name];
        if (builtin) {
          if (builtin.runtimeImport) this.imports.add(builtin.runtimeImport);
          const text = builtin.print((i, minPrec) => this.expr(expr.args[i]!, minPrec));
          return [text, builtin.prec ?? (builtin.async ? PREC.unary : PREC.postfix)];
        }
        const call = `${this.member(expr.name, "methods")}(${this.args(expr.args)})`;
        return this.asyncFunctions.has(expr.name)
          ? [`await ${call}`, PREC.unary]
          : [call, PREC.postfix];
      }
      case "new":
        return [`new ${expr.name}(${this.args(expr.args)})`, PREC.postfix];
      case "this":
        return ["this", PREC.postfix];
      case "parent":
        return ["super", PREC.postfix];
      case "static":
        return [`${expr.className}.${expr.name}`, PREC.postfix];
      case "method":
      case "staticCall": {
        const target =
          expr.kind === "method" ? this.expr(expr.target, PREC.postfix) : expr.className;
        const call = `${target}.${expr.name}(${this.args(expr.args)})`;
        return this.asyncFunctions.has(methodKey(expr.name))
          ? [`await ${call}`, PREC.unary]
          : [call, PREC.postfix];
      }
      case "list":
        return [`[${expr.items.map((i) => this.expr(i)).join(", ")}]`, PREC.postfix];
      case "record": {
        if (!expr.fields.length) return ["{}", PREC.postfix];
        return [
          `{ ${expr.fields.map((f) => `${f.name}: ${this.expr(f.value)}`).join(", ")} }`,
          PREC.postfix,
        ];
      }
      case "field":
        return [`${this.expr(expr.target, PREC.postfix)}.${expr.name}`, PREC.postfix];
      case "index":
        return [`${this.expr(expr.target, PREC.postfix)}[${this.expr(expr.index)}]`, PREC.postfix];
      case "prop":
        return [`${this.node(expr.node)}.${expr.name}`, PREC.postfix];
      case "isA":
        this.imports.add("isPrefabOf");
        return [`isPrefabOf(${this.expr(expr.node)}, ${this.sceneRef(expr.scene)})`, PREC.postfix];
      case "extension": {
        const found = findBlock(expr.extension, expr.block);
        const code = found
          ? this.fill(found.block.print.code ?? "", { ...expr, body: [] })
          : "undefined";
        return [code, PREC.postfix];
      }
      case "hole":
        return ["/* empty */", PREC.postfix];
    }
  }

  private args(args: Expr[]): string {
    return args.map((a) => this.expr(a)).join(", ");
  }

  private fill(template: string, use: ExtensionUse): string {
    const values: Record<string, string> = {
      ASYNC: pauses(use.body, this.asyncFunctions) ? "async " : "",
    };
    for (const [name, value] of Object.entries(use.fields))
      values[name] = typeof value === "number" ? String(value) : JSON.stringify(value);
    const params = Object.keys(findBlock(use.extension, use.block)?.block.args ?? {});
    use.args.forEach((arg, i) => {
      if (params[i]) values[params[i]] = this.expr(arg);
    });
    return fillTemplate(template, values, this.extNames.get(use.id) ?? {});
  }

  private spawnValues(values: FieldInit[] = []) {
    if (!values.length) return "";
    return `, { ${values.map((v) => `${v.name}: ${this.expr(v.value)}`).join(", ")} }`;
  }

  // A scene is imported by name, like a class, so spawning one passes the scene itself.
  private sceneRef(scene: string) {
    const type = identifierOf(scene) || "Scene";
    const name = sceneInCode(this.scene, scene, this.usedNodes);
    this.use("./scenes", name === type ? type : `${type} as ${name}`);
    return name;
  }

  private use(module: string, name: string) {
    this.libraries.set(module, (this.libraries.get(module) ?? new Set()).add(name));
  }

  private freshName(base: string): string {
    for (let n = 1; ; n++) {
      const name = `${base}${n}`;
      if (!this.usedNames.has(name)) {
        this.usedNames.add(name);
        return name;
      }
    }
  }

  /** Whether the nearest loop is a "forever". */
  private inForever = false;

  private counterName(): string {
    for (let n = this.repeatDepth; ; n++) {
      const name = COUNTERS[n] ?? `i${n + 1}`;
      if (!this.usedNames.has(name)) return name;
    }
  }

  private line(text: string, nodeId?: string) {
    const { indent } = this;
    // A block's comment goes above the first line printed for it.
    const note = nodeId && !this.noted.has(nodeId) && this.program.notes?.[nodeId]?.trim();
    if (note) {
      this.noted.add(nodeId);
      for (const part of note.split("\n")) this.out.push(`${indent}// ${part}`.trimEnd());
    }
    const open = this.out[this.out.length - 1];
    if (
      !nodeId &&
      /^}[);]*$/.test(text) &&
      open?.endsWith("{") &&
      open.startsWith(indent) &&
      open[indent.length] !== " "
    ) {
      this.out[this.out.length - 1] = open + this.punctuated(text);
      return;
    }
    this.out.push(indent + this.punctuated(text));
    if (nodeId) this.lines.set(nodeId, this.out.length);
  }

  private punctuated(line: string) {
    if (/^(\/\/|\/\*| \*)/.test(line)) return line;
    const { semicolons, singleQuotes } = this.style;
    const quoted = singleQuotes
      ? line.replace(/"(?:[^"\\]|\\.)*"/g, (text) =>
          /['"\\]/.test(text.slice(1, -1)) ? text : `'${text.slice(1, -1)}'`,
        )
      : line;
    return semicolons ? quoted : quoted.replace(/;$/, "");
  }

  private get indent() {
    return (this.kept?.indent ?? "  ").repeat(this.depth);
  }

  private blank() {
    this.out.push("");
  }

  private indented(body: () => void) {
    this.depth++;
    body();
    this.depth--;
  }
}

/** The check that a value read back from storage is the kind the variable holds. */
function kindCheck(name: string, type: Type | undefined): string {
  switch (type?.kind) {
    case "number":
      return `typeof ${name} === "number"`;
    case "text":
    case "color":
    case "image":
    case "font":
    case "sound":
    case "scene":
      return `typeof ${name} === "string"`;
    case "boolean":
      return `typeof ${name} === "boolean"`;
    case "list":
      return `Array.isArray(${name})`;
    case "record":
      return `typeof ${name} === "object" && ${name} !== null && !Array.isArray(${name})`;
    default:
      return `${name} !== null`;
  }
}

function printParams(params: Param[], print: (type: Type) => string): string {
  return params
    .map(
      (p) =>
        `${p.name}: ${print(p.type)}${p.default === undefined ? "" : ` = ${JSON.stringify(p.default)}`}`,
    )
    .join(", ");
}

function collectNames(program: Program): Set<string> {
  const names = new Set<string>();
  const visit = (body: Stmt[]) => {
    for (const stmt of body) {
      if (stmt.kind === "let") names.add(stmt.name);
      if (stmt.kind === "forEach" || stmt.kind === "count") names.add(stmt.item);
      if (stmt.kind === "if") {
        visit(stmt.thenBody);
        visit(stmt.elseBody);
      } else if ("body" in stmt) {
        visit(stmt.body);
      }
    }
  };
  visit(program.globals);
  for (const fn of program.functions) {
    fn.params.forEach((p) => names.add(p.name));
    visit(fn.body);
  }
  for (const script of program.scripts) {
    eventParams(script.event).forEach((p) => names.add(p.name));
    visit(script.body);
  }
  for (const member of (program.classes ?? []).flatMap((c) => c.members)) {
    if (member.kind === "field") continue;
    member.params.forEach((p) => names.add(p.name));
    visit(member.body);
  }
  return names;
}

const transitionArg = (kind: string | undefined) =>
  kind ? `, { transition: ${JSON.stringify(kind)} }` : "";

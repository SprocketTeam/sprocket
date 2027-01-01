import type { Ease } from "./ease.ts";
import type { AssetInfo } from "./values.ts";

export type Type =
  | { kind: "number" }
  | { kind: "text" }
  | { kind: "boolean" }
  /** A custom Sprocket type (capitalized): text holding a CSS color. */
  | { kind: "color" }
  /** Text that names one of the project's images or fonts, as `asset:<id>` (ADR 0070). */
  | { kind: "image" }
  | { kind: "font" }
  /** The name of a sound on some node's Audio modifier. */
  | { kind: "sound" }
  /** The name of a scene. */
  | { kind: "scene" }
  | { kind: "void" }
  | { kind: "list"; element: Type }
  | { kind: "record"; name: string }
  | { kind: "instance"; name: string }
  /** No type: anything goes, and nothing is checked. */
  | { kind: "any" }
  | { kind: "union"; options: Type[] }
  /** Saved data: values of one type, each under a text key, kept in localStorage as `store:key`. */
  | { kind: "store"; value: Type };

export type BinaryOp =
  | "+"
  | "-"
  | "*"
  | "/"
  | "%"
  | "&"
  | "|"
  | "^"
  | "<<"
  | ">>"
  | "=="
  | "!="
  | "<"
  | ">"
  | "<="
  | ">="
  | "and"
  | "or";

export type UnaryOp = "not" | "negate";

export type Expr =
  | { kind: "number"; id: string; value: number }
  | { kind: "text"; id: string; value: string }
  | { kind: "boolean"; id: string; value: boolean }
  | { kind: "var"; id: string; name: string }
  | { kind: "binary"; id: string; op: BinaryOp; left: Expr; right: Expr }
  | { kind: "unary"; id: string; op: UnaryOp; operand: Expr }
  /** `condition ? then : otherwise`: one of two values. */
  | { kind: "conditional"; id: string; condition: Expr; then: Expr; otherwise: Expr }
  | { kind: "call"; id: string; name: string; args: Expr[] }
  | { kind: "list"; id: string; elementType: Type; items: Expr[] }
  | { kind: "record"; id: string; name: string; fields: FieldInit[] }
  | { kind: "field"; id: string; target: Expr; name: string }
  | { kind: "index"; id: string; target: Expr; index: Expr }
  | { kind: "prop"; id: string; node: string; name: string }
  | {
      kind: "extension";
      id: string;
      extension: string;
      block: string;
      fields: ExtensionFields;
      args: Expr[];
    }
  | { kind: "new"; id: string; name: string; args: Expr[] }
  | { kind: "this"; id: string }
  /** `super` in `super.speak()`: this object, with the methods of the class its class extends. */
  | { kind: "parent"; id: string }
  /** Whether the named node is a placed copy of this scene (a prefab). */
  | { kind: "isA"; id: string; node: Expr; scene: string }
  | { kind: "method"; id: string; target: Expr; name: string; args: Expr[] }
  | { kind: "static"; id: string; className: string; name: string }
  | { kind: "staticCall"; id: string; className: string; name: string; args: Expr[] }
  | { kind: "hole"; id: string };

export interface FieldInit {
  name: string;
  value: Expr;
}

export interface LetStmt {
  kind: "let";
  id: string;
  name: string;
  type?: Type;
  value: Expr;
  /** A script variable that shows in the Inspector, where each node can set its own value. */
  public?: boolean;
  /** A script variable that keeps its value between runs: it starts at its saved value when there is one. */
  saved?: boolean;
  /** A script variable every node running the script shares (clones too), instead of one per node. */
  static?: boolean;
  /** The extension variable kind that keeps this saved variable too, like `cloud` (ADR 0043). */
  storage?: string;
}

export type ExtensionFields = Record<string, number | string>;

export const COUNT_MODES = ["to", "until", "down"] as const;
export type CountMode = (typeof COUNT_MODES)[number];

type StmtKind =
  | LetStmt
  | { kind: "set"; id: string; name: string; value: Expr }
  | { kind: "setField"; id: string; target: Expr; name: string; value: Expr }
  | { kind: "setIndex"; id: string; target: Expr; index: Expr; value: Expr }
  | { kind: "setProp"; id: string; node: string; name: string; value: Expr }
  | { kind: "nodeCall"; id: string; node: string; name: string; args?: Expr[] }
  /** Changes a number prop smoothly to `to` over `seconds` on the game's clock, like Godot's Tween. `wait` holds the script until it's done. */
  | {
      kind: "tween";
      id: string;
      node: string;
      name: string;
      to: Expr;
      seconds: Expr;
      ease: Ease;
      wait: boolean;
    }
  /** Shows another page of an app or starts another scene of a game, by name. `to`, when set, is the name instead of `scene`. */
  | { kind: "changeScene"; id: string; scene: string; to?: Expr; transition?: string }
  | { kind: "setStatic"; id: string; className: string; name: string; value: Expr }
  /** Runs the parent class's constructor. The first thing a subclass's constructor does. */
  | { kind: "super"; id: string; args: Expr[] }
  | { kind: "expr"; id: string; expr: Expr }
  | { kind: "if"; id: string; condition: Expr; thenBody: Stmt[]; elseBody: Stmt[] }
  | { kind: "while"; id: string; condition: Expr; body: Stmt[] }
  | { kind: "repeat"; id: string; times: Expr; body: Stmt[] }
  /** Counts by 1 from `from`, with `item` as the number: up `to` a number, up `until` just before it, or `down` to it. */
  | {
      kind: "count";
      id: string;
      item: string;
      mode: CountMode;
      from: Expr;
      to: Expr;
      body: Stmt[];
    }
  | { kind: "forEach"; id: string; item: string; list: Expr; body: Stmt[] }
  | { kind: "forever"; id: string; body: Stmt[] }
  | {
      kind: "extension";
      id: string;
      extension: string;
      block: string;
      fields: ExtensionFields;
      args: Expr[];
      body: Stmt[];
      /** C-blocks with a `catch` section: the blocks there. */
      catchBody?: Stmt[];
    }
  | { kind: "return"; id: string; value?: Expr }
  /** Ends the nearest loop. */
  | { kind: "break"; id: string }
  /** Skips to the nearest loop's next round. */
  | { kind: "continue"; id: string }
  /** Makes a copy of a node (this script's own without `node`), which runs its "when I start as a clone" scripts. */
  | { kind: "clone"; id: string; node?: string }
  | { kind: "deleteClone"; id: string }
  /** Moves the showing scene's Subscenes node on: to the next subscene, or the current one again. */
  | { kind: "subscene"; id: string; action: "next" | "restart" }
  /** Shows a subscene by its number (from 1) or its name. */
  | { kind: "switchSubscene"; id: string; to: Expr; transition?: string }
  /** Plays one of the script's node's sounds (its Audio modifier) by name; `wait` holds the script until it ends. */
  | { kind: "playSound"; id: string; sound: Expr; wait: boolean }
  /** Stops one of the script's node's sounds by name. */
  | { kind: "stopSound"; id: string; sound: Expr }
  /** Places a copy of a scene in the showing scene while it runs, like Godot's instantiate(). */
  | { kind: "spawn"; id: string; scene: string; x: Expr; y: Expr; values?: FieldInit[] }
  /** Places a copy of a scene inside a node, after what's already in it. `values` start its public variables. */
  | { kind: "spawnIn"; id: string; scene: string; node: string; values?: FieldInit[] }
  | { kind: "comment"; id: string; text: string };

/** `disabled`: turned off, so it doesn't run and prints as a comment. */
export type Stmt = StmtKind & { disabled?: true };

const BODIES = ["body", "thenBody", "elseBody", "catchBody"] as const;

/** A body without its disabled blocks; the same array when there are none. */
export function enabledBody(body: Stmt[]): Stmt[] {
  let changed = false;
  const out: Stmt[] = [];
  for (const stmt of body) {
    if (stmt.disabled) {
      changed = true;
      continue;
    }
    const inner: Partial<Record<(typeof BODIES)[number], Stmt[]>> = {};
    const bodies: typeof inner = stmt as object;
    for (const key of BODIES) {
      const was = bodies[key];
      const kept = was && enabledBody(was);
      if (kept !== was) inner[key] = kept;
    }
    const kept = Object.keys(inner).length ? ({ ...stmt, ...inner } as Stmt) : stmt;
    if (kept !== stmt) changed = true;
    out.push(kept);
  }
  return changed ? out : body;
}

/** The program as it runs: without its disabled blocks. The same object when there are none. */
export function withoutDisabled(program: Program): Program {
  let changed = false;
  const live = <T extends { body: Stmt[] }>(owner: T): T => {
    const body = enabledBody(owner.body);
    if (body === owner.body) return owner;
    changed = true;
    return { ...owner, body };
  };
  const functions = program.functions.map(live);
  const on = program.scripts.filter((script) => !script.disabled);
  if (on.length < program.scripts.length) changed = true;
  const scripts = on.map(live);
  const classes = program.classes?.map((c) => ({
    ...c,
    members: c.members.map((m) => (m.kind === "field" ? m : live(m))),
  }));
  return changed ? { ...program, functions, scripts, ...(classes && { classes }) } : program;
}

/** Whether a "break" in a loop's body ends that loop, and not one inside it. */
export function breaksOut(body: readonly Stmt[]): boolean {
  return body.some(
    (stmt) =>
      stmt.kind === "break" ||
      (stmt.kind === "if" && (breaksOut(stmt.thenBody) || breaksOut(stmt.elseBody))),
  );
}

export type DefaultValue = number | string | boolean;

export interface Param {
  name: string;
  type: Type;
  /** An optional input: a call can leave it out, and it gets this value (`name: T = value`). */
  default?: DefaultValue;
}

export function arityOf(params: Param[]): { required: number; max: number } {
  const optional = params.findIndex((p) => p.default !== undefined);
  return { required: optional < 0 ? params.length : optional, max: params.length };
}

export function startingDefault(type: Type): DefaultValue | undefined {
  if (type.kind === "number") return 0;
  if (type.kind === "text" || isAssetType(type)) return "";
  if (type.kind === "color") return "#000000";
  if (type.kind === "boolean") return false;
  return undefined;
}

export interface RecordDecl {
  id: string;
  name: string;
  fields: Param[];
}

/** Records every program has: a node's position and scale are Vector2s. */
export const BUILTIN_RECORDS: RecordDecl[] = [
  {
    id: "",
    name: "Vector2",
    fields: [
      { name: "x", type: { kind: "number" } },
      { name: "y", type: { kind: "number" } },
    ],
  },
];

export interface FunctionDecl {
  id: string;
  name: string;
  params: Param[];
  returns: Type;
  body: Stmt[];
}

export type ScriptEvent =
  | { kind: "started" }
  | { kind: "cloned" }
  /** Runs once per frame, given `delta`: the seconds since the last frame. */
  | { kind: "frame" }
  /** `up`: when the key is let go, not pressed. */
  | { kind: "key"; key: string; up?: true }
  /** A subscene of the showing scene's Subscenes node was shown, fresh. */
  | { kind: "subsceneStarted" }
  /** `filter`: runs only when the signal's first input is this, like an animation event's name. */
  /** When the first input is an instance, `node` is a prefab and any copy of it is heard (see copies.ts). */
  | { kind: "signal"; node: string; signal: string; params: Param[]; filter?: string }
  | { kind: "extension"; extension: string; block: string; fields: ExtensionFields };

export const FRAME_PARAMS: Param[] = [{ name: "delta", type: { kind: "number" } }];

/** The variables an event hands its script. */
export function eventParams(event: ScriptEvent): Param[] {
  if (event.kind === "signal") return event.params;
  if (event.kind === "frame") return FRAME_PARAMS;
  return [];
}

export interface Script {
  id: string;
  event: ScriptEvent;
  body: Stmt[];
  /** Turned off with its whole event: it never runs, and prints as a comment. */
  disabled?: true;
}

export interface SceneInfo {
  nodes: Record<string, SceneNodeInfo>;
  /** The scene's nodes this script can't use, by name: the node each is in (ADR 0073). */
  hidden?: Record<string, string>;
  self?: string;
  /** Every scene, for "open page" and "change scene". */
  scenes?: string[];
  /** The subscenes the showing scene's Subscenes node can switch to, in order. */
  subscenes?: string[];
  /** The project's audio buses, for the Mixer blocks. */
  buses?: string[];
  /** The project's images, sounds, and fonts. */
  assets?: AssetInfo[];
  /** The names of every node's sounds, for the Sound type. */
  sounds?: string[];
  /** Scenes made to be placed in others (prefabs), for "spawn" and "is prefab of". */
  prefabs?: string[];
  /** The public variables of each scene's root, which "spawn" can set, by scene name. */
  spawnValues?: Record<string, Record<string, Type>>;
  /** What a copy of each of those scenes looks like: its props, its script's variables, and its signals. */
  copies?: Record<string, SceneNodeInfo>;
  /** The scenes that are UI pages: going to one reads "open page". */
  pages?: string[];
  /** An app project: blocks say page and subpage where a game says scene and subscene. */
  app?: boolean;
  /** A game's script, which is a class (ADR 0022); an app's scripts stay freeform. */
  game?: boolean;
  /** A script file: there's only one of it, so every variable is static. */
  singleton?: boolean;
  /** Runs on the server for a match, away from every scene (ADR 0067). */
  server?: boolean;
  /** Records another file declares for every script, like an Autoload's Task. */
  records?: RecordDecl[];
}

export const SELF = "self";

export interface SceneNodeInfo {
  type: string;
  props: Record<string, Type>;
  signals: Record<string, Param[]>;
  methods?: string[];
  /** What the methods that take something take, by method. */
  methodParams?: Record<string, Param[]>;
  /** The values a text prop takes, by prop, for its dropdown. */
  choices?: Record<string, string[]>;
  /** Its scripts' private variables, by name: the script file each is in. */
  privateFields?: Record<string, string>;
  /** The names of its sounds, from its Audio modifier. */
  sounds?: string[];
  /** The values an event block can wait for in a signal's first input, by signal, like a Sprite's animation events. */
  signalFilters?: Record<string, string[]>;
  /** Where printed TypeScript imports it from: an Autoload's own file; the scene's nodes are "./scene". */
  module?: string;
}

export interface StoreDecl {
  id: string;
  name: string;
  value: Type;
}

export type Access = "public" | "private" | "protected";

export interface FieldDecl {
  kind: "field";
  id: string;
  name: string;
  type: Type;
  /** Without one, the constructor must set it. */
  value?: Expr;
  access: Access;
  static: boolean;
  /** Only a starting value or the constructor sets it. */
  readonly?: true;
}

export interface MethodDecl extends FunctionDecl {
  kind: "method";
  access: Access;
  static: boolean;
  /** Has no body: each class that extends this one has to have it. */
  abstract?: true;
}

export interface ConstructorDecl {
  kind: "constructor";
  id: string;
  params: Param[];
  body: Stmt[];
}

export type ClassMember = FieldDecl | MethodDecl | ConstructorDecl;

export interface ClassDecl {
  id: string;
  name: string;
  extends?: string;
  /** Only made to be extended: `new` can't make one. */
  abstract?: true;
  members: ClassMember[];
}

export function fieldsOf(decl: ClassDecl): FieldDecl[] {
  return decl.members.filter((m): m is FieldDecl => m.kind === "field");
}

export function methodsOf(decl: ClassDecl): MethodDecl[] {
  return decl.members.filter((m): m is MethodDecl => m.kind === "method");
}

export function constructorOf(decl: ClassDecl): ConstructorDecl | undefined {
  return decl.members.find((m): m is ConstructorDecl => m.kind === "constructor");
}

export function modifiersOf(member: {
  access: Access;
  static: boolean;
  readonly?: true;
  abstract?: true;
}): string {
  const { access, static: isStatic, abstract, readonly } = member;
  return [access, isStatic && "static", abstract && "abstract", readonly && "readonly"]
    .filter(Boolean)
    .join(" ");
}

export interface Program {
  records: RecordDecl[];
  /** Opt-in: most programs are functions and records, and never declare one. */
  classes?: ClassDecl[];
  stores?: StoreDecl[];
  globals: LetStmt[];
  functions: FunctionDecl[];
  scripts: Script[];
  /** Comments on blocks, by the id of the block (statement, script, function…) they're on. */
  notes?: Record<string, string>;
  /** How a note's bubble was left, by the same block id; only what differs from closed at the default size. */
  noteViews?: Record<string, NoteView>;
  /**
   * Comments in the text that aren't about a block, like code someone commented out: by the id of
   * the declaration below them, `after:` a statement that ends its body, `end:` a class, or
   * above (`top`), at the end of (`end`), or below (`bottom`) the script's class.
   */
  comments?: Record<string, string>;
}

export interface NoteView {
  open?: boolean;
  width?: number;
  height?: number;
}

type PlainKind = "number" | "text" | "boolean" | "color" | "void" | "any" | AssetTypeKind;

const plain = (kind: PlainKind): Type => ({ kind });

export const types = {
  number: plain("number"),
  text: plain("text"),
  boolean: plain("boolean"),
  color: plain("color"),
  image: plain("image"),
  font: plain("font"),
  sound: plain("sound"),
  scene: plain("scene"),
  void: plain("void"),
  list: (element: Type): Type => ({ kind: "list", element }),
  record: (name: string): Type => ({ kind: "record", name }),
  instance: (name: string): Type => ({ kind: "instance", name }),
  any: plain("any"),
  union: (...options: Type[]): Type => unionOf(options),
  store: (value: Type): Type => ({ kind: "store", value }),
};

/** Flattens and dedupes; `any` swallows the rest, and a single option is just that type. */
export function unionOf(options: Type[]): Type {
  const flat: Type[] = [];
  for (const option of options.flatMap((t) => (t.kind === "union" ? t.options : [t]))) {
    if (option.kind === "any") return types.any;
    if (!flat.some((t) => sameType(t, option))) flat.push(option);
  }
  return flat.length === 1 ? flat[0]! : { kind: "union", options: flat };
}

export function sameType(a: Type, b: Type): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "list" && b.kind === "list") return sameType(a.element, b.element);
  if (a.kind === "record" && b.kind === "record") return a.name === b.name;
  if (a.kind === "instance" && b.kind === "instance") return a.name === b.name;
  if (a.kind === "store" && b.kind === "store") return sameType(a.value, b.value);
  if (a.kind === "union" && b.kind === "union")
    return (
      a.options.length === b.options.length &&
      a.options.every((x) => b.options.some((y) => sameType(x, y)))
    );
  return true;
}

export function assignable(to: Type, from: Type): boolean {
  if (to.kind === "any" || from.kind === "any") return true;
  if (from.kind === "union") return from.options.every((option) => assignable(to, option));
  if (to.kind === "union") return to.options.some((option) => assignable(option, from));
  if (to.kind === "list" && from.kind === "list") return assignable(to.element, from.element);
  if (to.kind === "instance" && from.kind === "instance") return extendsClass(from.name, to.name);
  // A Color is text underneath: text goes in (checked when it runs), and it reads as text.
  if (isTextLike(to) && isTextLike(from)) return true;
  return sameType(to, from);
}

type AssetTypeKind = "image" | "font" | "sound" | "scene";

/** The types whose values come from the project, by the name TypeScript has for each. */
export const ASSET_TYPES: Record<AssetTypeKind, string> = {
  image: "ImageAsset",
  font: "FontAsset",
  sound: "SoundName",
  scene: "SceneName",
};

export const isAssetType = (type: Type): type is { kind: AssetTypeKind } =>
  Object.hasOwn(ASSET_TYPES, type.kind);

/** Text underneath, so it goes wherever text does. */
export const isTextLike = (type: Type) =>
  type.kind === "text" || type.kind === "color" || isAssetType(type);

/** Sprocket's own types are capitalized, like `Color`. */
export function isSprocketType(type: Type): boolean {
  return type.kind === "color" || isAssetType(type);
}

// Set while checking a program, so a subclass's objects fit where its parent's are expected.
let parentOf: (name: string) => string | undefined = () => undefined;

export function withClasses<T>(classes: readonly ClassDecl[] | undefined, body: () => T): T {
  const outer = parentOf;
  const parents = new Map((classes ?? []).map((c) => [c.name, c.extends]));
  parentOf = (name) => parents.get(name) ?? outer(name);
  try {
    return body();
  } finally {
    parentOf = outer;
  }
}

export function extendsClass(name: string, ancestor: string): boolean {
  const seen = new Set<string>();
  for (let at: string | undefined = name; at && !seen.has(at); at = parentOf(at)) {
    if (at === ancestor) return true;
    seen.add(at);
  }
  return false;
}

export function onlyKinds(type: Type, kinds: Type["kind"][]): boolean {
  if (type.kind === "any") return true;
  if (type.kind === "union") return type.options.every((option) => onlyKinds(option, kinds));
  return kinds.includes(type.kind) || (kinds.includes("text") && isTextLike(type));
}

/** The type with its article: "a list of text", "an Image". */
export function describeOne(type: Type): string {
  const words = describeType(type);
  return `${/^[aeiou]/i.test(words) ? "an" : "a"} ${words}`;
}

export function describeType(type: Type): string {
  switch (type.kind) {
    case "list": {
      const element = describeType(type.element);
      return `list of ${type.element.kind === "union" ? `(${element})` : element}`;
    }
    case "record":
    case "instance":
      return type.name;
    case "union":
      return type.options.map(describeType).join(" or ");
    case "store":
      return `storage of ${describeType(type.value)}`;
    case "color":
      return "Color";
    case "image":
      return "Image";
    case "font":
      return "Font";
    case "sound":
      return "Sound";
    case "scene":
      return "Scene";
    default:
      return type.kind;
  }
}

/** A comment directly under a hat block describes that function or event handler. */
export function descriptionOf(body: readonly Stmt[]): string | undefined {
  const first = body[0];
  return first?.kind === "comment" && first.text.trim() ? first.text.trim() : undefined;
}

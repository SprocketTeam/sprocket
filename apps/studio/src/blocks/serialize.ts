import type {
  Access,
  ClassDecl,
  ClassMember,
  CountMode,
  Ease,
  Expr,
  ExtensionFields,
  FieldInit,
  FunctionDecl,
  LetStmt,
  NoteView,
  Param,
  Program,
  Script,
  Stmt,
  Type,
  ValueSet,
} from "@sprocket/lang";
import {
  arityOf,
  breaksOut,
  builtins,
  constructorOf,
  findBlock,
  fitsMenu,
  fromCopies,
  identifierOf,
  modifiersOf,
  SELF,
  setOfType,
  types,
} from "@sprocket/lang";
import type * as Blockly from "blockly/core";

export interface BlockState {
  type: string;
  id?: string;
  x?: number;
  y?: number;
  fields?: Record<string, string | number | boolean>;
  inputs?: Record<string, ConnectionState>;
  next?: ConnectionState;
  extraState?: unknown;
  icons?: { comment?: CommentState };
  disabledReasons?: string[];
}

/** Blockly's own reason for a block someone turned off. */
export const DISABLED = "MANUALLY_DISABLED";

/** Blockly's comment icon on a block. Only the text is saved; the bubble opens closed. */
export interface CommentState {
  text: string;
  pinned?: boolean;
  height?: number;
  width?: number;
}

function eachBlock(blocks: (BlockState | undefined)[], visit: (block: BlockState) => void) {
  for (const block of blocks) {
    if (!block) continue;
    visit(block);
    for (const input of Object.values(block.inputs ?? {})) eachBlock([input.block], visit);
    eachBlock([block.next?.block], visit);
  }
}

export interface ConnectionState {
  block?: BlockState;
  shadow?: BlockState;
}

export interface WorkspaceState {
  blocks?: { languageVersion: number; blocks: BlockState[] };
}

export type Layout = Record<string, StackLayout>;

export interface StackLayout {
  x: number;
  y: number;
  inputs?: InputsLayout;
  /** The blocks themselves when they're under no event. They aren't code, so only the canvas has them. */
  loose?: BlockState;
}

export type InputsLayout = "row" | "column";

export const HOLE = "sp_hole";
/** A function's input, shown in its definition: drag it out for a block with its name. */
export const PARAM = "sp_param";
/** Text picked from a known set, like an image or a layer; it reads back as text. */
export const CHOICE = "sp_choice";

export const LITERALS = new Set(["sp_number", "sp_text", "sp_color", CHOICE]);

export const BODY_INPUTS = { BODY: "body", THEN: "then", ELSE: "else", CATCH: "catch" } as const;

export type Stateful<T> = Blockly.BlockSvg & { extra: T };

/** What a FILTER dropdown shows for a script that runs whatever the signal says. */
export const ANY = "\0any";

/** Signals whose first input is picked in a dropdown. */
const PICKED_SIGNALS = new Set(["animationEvent"]);

export interface SignalExtra {
  params: Param[];
  /** It waits for one value of the signal's first input, picked in its FILTER dropdown. */
  filter?: boolean;
}
export interface FunctionExtra {
  params: Param[];
  returns: Type;
  inputs?: InputsLayout;
  /** A method with no body, for the classes that extend this one to have. */
  abstract?: true;
}
export interface LetExtra {
  type?: Type;
  /** A script variable shown in the Inspector, set per node. */
  public?: boolean;
  /** A script variable that keeps its value between runs. */
  saved?: boolean;
  /** The extension variable kind that keeps it too, like `cloud`. */
  storage?: string;
  /** A script variable every node running the script shares. */
  static?: boolean;
}
export interface CallExtra {
  name: string;
  arity: number;
  callId?: string;
  required?: number;
}
export interface BinaryExtra {
  terms: number;
  /** One per operator, left to right; the root operator's node takes the block's id. */
  ids?: string[];
}

type Binary = Extract<Expr, { kind: "binary" }>;
type BinaryOp = Binary["op"];

// Only same-kind operators chain: math with math, and/or with and/or. Comparisons never do.
const CHAIN_PRECEDENCE: Partial<Record<BinaryOp, number>> = {
  or: 0,
  and: 1,
  "+": 2,
  "-": 2,
  "*": 3,
  "/": 3,
  "%": 3,
};
export const chains = (op: string) => op in CHAIN_PRECEDENCE;
const precedence = (op: BinaryOp) => CHAIN_PRECEDENCE[op] ?? 0;
const logic = (op: BinaryOp) => op === "and" || op === "or";
const sameKind = (a: BinaryOp, b: BinaryOp) => chains(a) && chains(b) && logic(a) === logic(b);

function binaryChain(expr: Binary) {
  const terms: Expr[] = [];
  const ops: BinaryOp[] = [];
  const ids: string[] = [];
  // Left-associative: a child inlines when it wouldn't need brackets in the printed code.
  const walk = (e: Expr, inline: boolean) => {
    if (!inline || e.kind !== "binary") return void terms.push(e);
    const left = e.left.kind === "binary" && sameKind(e.left.op, e.op);
    const right = e.right.kind === "binary" && sameKind(e.right.op, e.op);
    walk(e.left, left && precedence((e.left as Binary).op) >= precedence(e.op));
    ops.push(e.op);
    ids.push(e.id);
    walk(e.right, right && precedence((e.right as Binary).op) > precedence(e.op));
  };
  walk(expr, chains(expr.op));
  return { terms, ops, ids };
}

export function chainTree(id: string, terms: Expr[], ops: BinaryOp[], ids: string[] = []): Expr {
  let k = 0;
  const slots = new Map<Expr, number>();
  const climb = (min: number): Expr => {
    let left = terms[k]!;
    while (k < ops.length && precedence(ops[k]!) >= min) {
      const at = k++;
      const right = climb(precedence(ops[at]!) + 1);
      left = { kind: "binary", id: "", op: ops[at]!, left, right };
      slots.set(left, at);
    }
    return left;
  };
  const tree = climb(0);
  const root = slots.get(tree);
  const name = (e: Expr): Expr => {
    const slot = slots.get(e);
    if (slot === undefined || e.kind !== "binary") return e;
    const kept = ids[slot];
    const nodeId = slot === root ? id : kept && kept !== id ? kept : `${id}.${slot}`;
    return { ...e, id: nodeId, left: name(e.left), right: name(e.right) };
  };
  return name(tree);
}

export interface IfExtra {
  hasElse: boolean;
}
export interface ReturnExtra {
  hasValue: boolean;
}
export interface ListExtra {
  elementType: Type;
  count: number;
}
export interface RecordExtra {
  name: string;
  fields: string[];
}
/** The prefab's public variables a spawn block starts, in order. */
export interface SpawnExtra {
  values: string[];
}
export interface ClassExtra {
  extends?: string;
  abstract?: true;
}
export interface ArgsExtra {
  arity: number;
  callId?: string;
}

export function parseModifiers(text: string): {
  access: Access;
  static: boolean;
  readonly?: true;
} {
  const [access, ...rest] = text.split(" ");
  return {
    access: access === "private" || access === "protected" ? access : "public",
    static: rest.includes("static"),
    ...(rest.includes("readonly") && { readonly: true }),
  };
}

let classes: ClassDecl[] = [];

export function lineage(classList: ClassDecl[], name: string): ClassDecl[] {
  const out: ClassDecl[] = [];
  for (let at = classList.find((c) => c.name === name); at && !out.includes(at);) {
    out.push(at);
    const parent: string | undefined = at.extends;
    at = parent ? classList.find((c) => c.name === parent) : undefined;
  }
  return out;
}

export function constructorArity(classList: ClassDecl[], name: string): number {
  for (const decl of lineage(classList, name)) {
    const found = constructorOf(decl);
    if (found) return found.params.length;
  }
  return 0;
}

export function methodArity(
  classList: ClassDecl[],
  name: string,
  isStatic: boolean,
  className?: string,
): number {
  for (const decl of className ? lineage(classList, className) : classList)
    for (const m of decl.members)
      if (m.kind === "method" && m.name === name && m.static === isStatic) return m.params.length;
  return 0;
}

export function programToState(program: Program, layout: Layout = {}): WorkspaceState {
  optionalFunctions = new Map(
    program.functions.flatMap((f) => {
      const arity = arityOf(f.params);
      return arity.required < arity.max ? [[f.name, arity] as const] : [];
    }),
  );
  classes = program.classes ?? [];
  const tops: BlockState[] = [
    ...program.globals.map((g) => ({ ...letBlock(g), type: "sp_global" })),
    ...classes.map(classBlock),
    ...program.functions.map(functionBlock),
    ...program.scripts.map((script) => ({
      ...scriptBlock(script),
      ...(script.disabled && { disabledReasons: [DISABLED] }),
    })),
  ];
  const ids = new Set<string | undefined>();
  eachBlock(tops, (block) => ids.add(block.id));
  // A copy, because placing it and its comments below changes it.
  for (const [id, { loose }] of Object.entries(layout))
    if (loose && !ids.has(id)) tops.push(structuredClone({ ...loose, id }));
  let y = Math.max(20, ...Object.values(layout).map((at) => at.y + 160));
  for (const top of tops) {
    const at = layout[top.id!];
    if (top.type === "sp_function" && at?.inputs)
      top.extraState = { ...(top.extraState as FunctionExtra), inputs: at.inputs };
    top.x = at?.x ?? 24;
    top.y = at?.y ?? y;
    if (!at) y += 60 + 34 * countStatements(top);
  }
  const { notes, noteViews } = program;
  if (notes)
    eachBlock(tops, (block) => {
      const text = block.id && notes[block.id];
      if (!text) return;
      const view = noteViews?.[block.id!];
      block.icons = {
        comment: {
          text,
          pinned: view?.open === true,
          ...(view?.width !== undefined && view.height !== undefined
            ? { width: view.width, height: view.height }
            : {}),
        },
      };
    });
  return { blocks: { languageVersion: 0, blocks: tops } };
}

function countStatements(block: BlockState | undefined): number {
  if (!block) return 0;
  let n = 1;
  for (const input of Object.values(block.inputs ?? {})) n += countStatements(input.block);
  return n + countStatements(block.next?.block);
}

function functionBlock(fn: FunctionDecl): BlockState {
  const extra: FunctionExtra = { params: fn.params, returns: fn.returns };
  return {
    type: "sp_function",
    id: fn.id,
    fields: { NAME: fn.name },
    extraState: extra,
    next: body(fn.body),
  };
}

function classBlock(decl: ClassDecl): BlockState {
  const extra: ClassExtra = {
    ...(decl.extends && { extends: decl.extends }),
    ...(decl.abstract && { abstract: true }),
  };
  return {
    type: "sp_class",
    id: decl.id,
    fields: { NAME: decl.name },
    extraState: extra,
    next: chainOf(decl.members.map(memberBlock)),
  };
}

function memberBlock(member: ClassMember): BlockState {
  switch (member.kind) {
    case "field":
      return {
        type: "sp_class_field",
        id: member.id,
        fields: {
          MODIFIERS: modifiersOf(member),
          NAME: member.name,
          TYPE: JSON.stringify(member.type),
        },
        inputs: { VALUE: value(member.value) },
      };
    case "method": {
      const { abstract, ...plain } = member;
      const extra: FunctionExtra = {
        params: member.params,
        returns: member.returns,
        ...(abstract && { abstract }),
      };
      return {
        type: "sp_method",
        id: member.id,
        fields: { MODIFIERS: modifiersOf(plain), NAME: member.name },
        extraState: extra,
        ...(!abstract && { inputs: { BODY: body(member.body) } }),
      };
    }
    case "constructor": {
      const extra: FunctionExtra = { params: member.params, returns: { kind: "void" } };
      return {
        type: "sp_constructor",
        id: member.id,
        extraState: extra,
        inputs: { BODY: body(member.body) },
      };
    }
  }
}

function chainOf(blocks: BlockState[]): ConnectionState {
  for (let i = 0; i < blocks.length - 1; i++) blocks[i]!.next = { block: blocks[i + 1]! };
  return blocks[0] ? { block: blocks[0] } : {};
}

function argsOf(args: Expr[], arity: number) {
  const extra: ArgsExtra = { arity: Math.max(arity, args.length) };
  const inputs = Object.fromEntries(
    Array.from({ length: extra.arity }, (_, i) => [`ARG${i}`, value(args[i])]),
  );
  return { extraState: extra, inputs };
}

function scriptBlock(script: Script): BlockState {
  const { event } = script;
  if (event.kind === "started")
    return { type: "sp_when_started", id: script.id, next: body(script.body) };
  if (event.kind === "cloned")
    return { type: "sp_when_cloned", id: script.id, next: body(script.body) };
  if (event.kind === "frame")
    return { type: "sp_when_frame", id: script.id, next: body(script.body) };
  if (event.kind === "subsceneStarted")
    return { type: "sp_when_subscene_starts", id: script.id, next: body(script.body) };
  if (event.kind === "key")
    return {
      type: "sp_when_key",
      id: script.id,
      fields: { KEY: event.key, WHEN: event.up ? "released" : "pressed" },
      next: body(script.body),
    };
  if (event.kind === "extension" && !findBlock(event.extension, event.block))
    return {
      type: MISSING.hat,
      id: script.id,
      extraState: { node: event },
      next: body(script.body),
    };
  if (event.kind === "extension")
    return {
      type: extensionType(event.extension, event.block),
      id: script.id,
      fields: event.fields,
      next: body(script.body),
    };
  const filtered = event.filter !== undefined || PICKED_SIGNALS.has(event.signal);
  const extra: SignalExtra = { params: event.params, ...(filtered && { filter: true }) };
  return {
    type: fromCopies(event) ? "sp_when_copy_signal" : "sp_when_signal",
    id: script.id,
    fields: {
      NODE: event.node,
      SIGNAL: event.signal,
      ...(filtered && { FILTER: event.filter ?? ANY }),
    },
    extraState: extra,
    next: body(script.body),
  };
}

function body(stmts: Stmt[]): ConnectionState {
  const first = chain(stmts);
  return first ? { block: first } : {};
}

function chain(stmts: Stmt[]): BlockState | undefined {
  let first: BlockState | undefined;
  let last: BlockState | undefined;
  for (const stmt of stmts) {
    const block = stmtBlock(stmt);
    if (stmt.disabled) block.disabledReasons = [DISABLED];
    if (last) last.next = { block };
    else first = block;
    last = block;
  }
  return first;
}

/** `ends`: a "break" inside can end it, so blocks can go under it. */
export interface ForeverExtra {
  ends?: boolean;
}

export const SCENE_MENU = "sp_scene_menu";

/** A menu nothing is picked in yet, which reads back as an empty slot. */
export const BLANK = "\0";

export interface ChoiceExtra {
  /** What the menu lists. */
  set?: ValueSet;
  /** The value's name, for a preview, which has no project to look it up in. */
  label?: string;
}

export function choiceMenu(value: string, set?: ValueSet, label?: string): BlockState {
  const extra: ChoiceExtra = { ...(set && { set }), ...(label !== undefined && { label }) };
  return {
    type: CHOICE,
    fields: { CHOICE: value },
    ...((set || label !== undefined) && { extraState: extra }),
  };
}

export function sceneMenu(scene: string): BlockState {
  return { type: SCENE_MENU, fields: { SCENE: scene } };
}

export const subsceneMenu = (name: string) => choiceMenu(name, { kind: "subscene" });
export const soundMenu = (name: string) => choiceMenu(name, { kind: "sound", own: true });
export const busMenu = (name: string) => choiceMenu(name, { kind: "bus" });

/** Builtins whose first input names an audio bus. */
export const BUS_CALLS = new Set([
  "setVolume",
  "changeVolume",
  "volumeOf",
  "muteBus",
  "unmuteBus",
  "busMuted",
]);

/** A slot that takes a value from a set: a menu, with anything computed on top of it. */
export function valueIn(expr: Expr, set: ValueSet): ConnectionState {
  if (expr.kind === "hole") return { shadow: { ...choiceMenu(BLANK, set), id: expr.id } };
  if (expr.kind === "text" && fitsMenu(set, expr.value))
    return { shadow: { ...choiceMenu(expr.value, set), id: expr.id } };
  if (expr.kind === "text" || expr.kind === "number") return value(expr);
  return { shadow: choiceMenu(BLANK, set), block: exprBlock(expr) };
}

/** What a slot for a type starts as, when its values come from the project. */
export function menuFor(type: Type | undefined): ConnectionState | undefined {
  const set = setOfType(type);
  return set && { shadow: choiceMenu(BLANK, set) };
}

export function value(expr: Expr | undefined): ConnectionState {
  if (!expr || expr.kind === "hole")
    return { shadow: { type: HOLE, ...(expr && { id: expr.id }) } };
  if (expr.kind === "number" || expr.kind === "text") return { shadow: exprBlock(expr) };
  return { shadow: { type: HOLE }, block: exprBlock(expr) };
}

function letBlock(stmt: LetStmt): BlockState {
  const extra: LetExtra = {
    ...(stmt.type && { type: stmt.type }),
    ...(stmt.public && { public: true }),
    ...(stmt.static && { static: true }),
    ...(stmt.saved && { saved: true }),
    ...(stmt.storage && { storage: stmt.storage }),
  };
  return {
    type: "sp_let",
    id: stmt.id,
    fields: { NAME: stmt.name },
    extraState: extra,
    inputs: { VALUE: value(stmt.value) },
  };
}

export function stmtBlock(stmt: Stmt): BlockState {
  switch (stmt.kind) {
    case "let":
      return letBlock(stmt);
    case "set":
      return {
        type: "sp_set",
        id: stmt.id,
        fields: { NAME: stmt.name },
        inputs: { VALUE: value(stmt.value) },
      };
    case "setField":
      return {
        type: "sp_set_field",
        id: stmt.id,
        fields: { NAME: stmt.name },
        inputs: { TARGET: value(stmt.target), VALUE: value(stmt.value) },
      };
    case "setIndex":
      return {
        type: "sp_set_index",
        id: stmt.id,
        inputs: {
          TARGET: value(stmt.target),
          INDEX: value(stmt.index),
          VALUE: value(stmt.value),
        },
      };
    case "setProp":
      return {
        type: "sp_set_prop",
        id: stmt.id,
        fields: { NODE: stmt.node, PROP: stmt.name },
        inputs: { VALUE: value(stmt.value) },
      };
    case "tween":
      return {
        type: stmt.wait ? "sp_tween_wait" : "sp_tween",
        id: stmt.id,
        fields: { NODE: stmt.node, PROP: stmt.name, EASE: stmt.ease },
        inputs: { TO: value(stmt.to), SECONDS: value(stmt.seconds) },
      };
    case "nodeCall":
      if (stmt.name === "shake") {
        const [strength, seconds] = stmt.args ?? [];
        return {
          type: "sp_shake",
          id: stmt.id,
          fields: { NODE: stmt.node },
          inputs: {
            ...(strength && { STRENGTH: value(strength) }),
            ...(seconds && { SECONDS: value(seconds) }),
          },
        };
      }
      return {
        type: "sp_node_call",
        id: stmt.id,
        fields: { NODE: stmt.node, METHOD: stmt.name },
      };
    case "setStatic":
      return {
        type: "sp_set_static",
        id: stmt.id,
        fields: { CLASS: stmt.className, NAME: stmt.name },
        inputs: { VALUE: value(stmt.value) },
      };
    case "super": {
      const parent = classes.find((c) =>
        c.members.some((m) => m.kind === "constructor" && m.body.includes(stmt)),
      )?.extends;
      return {
        type: "sp_super",
        id: stmt.id,
        ...argsOf(stmt.args, parent ? constructorArity(classes, parent) : 0),
      };
    }
    case "expr": {
      if (stmt.expr.kind === "method" || stmt.expr.kind === "staticCall") {
        const call = exprBlock(stmt.expr);
        (call.extraState as ArgsExtra).callId = stmt.expr.id;
        const type = stmt.expr.kind === "method" ? "sp_method_call" : "sp_static_call";
        return { ...call, type, id: stmt.id };
      }
      if (stmt.expr.kind !== "call") {
        return { type: "sp_eval", id: stmt.id, inputs: { VALUE: value(stmt.expr) } };
      }
      const call = callBlock(stmt.expr);
      (call.extraState as CallExtra).callId = stmt.expr.id;
      return { ...call, type: "sp_call_statement", id: stmt.id };
    }
    case "if": {
      const extra: IfExtra = { hasElse: stmt.elseBody.length > 0 };
      return {
        type: "sp_if",
        id: stmt.id,
        extraState: extra,
        inputs: {
          CONDITION: value(stmt.condition),
          THEN: body(stmt.thenBody),
          ...(extra.hasElse && { ELSE: body(stmt.elseBody) }),
        },
      };
    }
    case "while":
      return {
        type: "sp_while",
        id: stmt.id,
        inputs: { CONDITION: value(stmt.condition), BODY: body(stmt.body) },
      };
    case "repeat":
      return {
        type: "sp_repeat",
        id: stmt.id,
        inputs: { TIMES: value(stmt.times), BODY: body(stmt.body) },
      };
    case "forEach":
      return {
        type: "sp_for_each",
        id: stmt.id,
        fields: { ITEM: stmt.item },
        inputs: { LIST: value(stmt.list), BODY: body(stmt.body) },
      };
    case "count":
      return {
        type: "sp_count",
        id: stmt.id,
        fields: { ITEM: stmt.item, MODE: stmt.mode },
        inputs: { FROM: value(stmt.from), TO: value(stmt.to), BODY: body(stmt.body) },
      };
    case "forever":
      return {
        type: "sp_forever",
        id: stmt.id,
        ...(breaksOut(stmt.body) && { extraState: { ends: true } satisfies ForeverExtra }),
        inputs: { BODY: body(stmt.body) },
      };
    case "break":
      return { type: "sp_break", id: stmt.id };
    case "continue":
      return { type: "sp_continue", id: stmt.id };
    case "extension":
      if (!findBlock(stmt.extension, stmt.block))
        return { type: MISSING.statement, id: stmt.id, extraState: { node: stmt } };
      return {
        type: extensionType(stmt.extension, stmt.block),
        id: stmt.id,
        fields: stmt.fields,
        inputs: {
          ...argInputs(stmt.args),
          ...(stmt.body.length && { BODY: body(stmt.body) }),
          ...(stmt.catchBody?.length && { CATCH: body(stmt.catchBody) }),
        },
      };
    case "return": {
      const extra: ReturnExtra = { hasValue: stmt.value !== undefined };
      return {
        type: "sp_return",
        id: stmt.id,
        extraState: extra,
        ...(stmt.value && { inputs: { VALUE: value(stmt.value) } }),
      };
    }
    case "clone":
      return { type: "sp_clone", id: stmt.id, fields: { NODE: stmt.node ?? SELF } };
    case "deleteClone":
      return { type: "sp_delete_clone", id: stmt.id };
    case "comment":
      return { type: "sp_comment", id: stmt.id, fields: { TEXT: stmt.text } };
    case "subscene":
      return {
        type: stmt.action === "next" ? "sp_next_subscene" : "sp_restart_subscene",
        id: stmt.id,
      };
    case "switchSubscene":
      return {
        type: stmt.transition ? "sp_switch_subscene_with" : "sp_switch_subscene",
        id: stmt.id,
        ...(stmt.transition && { fields: { TRANSITION: stmt.transition } }),
        inputs: {
          TO: valueIn(stmt.to, { kind: "subscene" }),
        },
      };
    case "playSound":
      return {
        type: stmt.wait ? "sp_play_sound" : "sp_start_sound",
        id: stmt.id,
        inputs: {
          SOUND: valueIn(stmt.sound, { kind: "sound", own: true }),
        },
      };
    case "stopSound":
      return {
        type: "sp_stop_sound",
        id: stmt.id,
        inputs: {
          SOUND: valueIn(stmt.sound, { kind: "sound", own: true }),
        },
      };
    case "spawn":
      return {
        type: "sp_spawn",
        id: stmt.id,
        fields: { SCENE: stmt.scene },
        ...spawnState(stmt.values, { X: value(stmt.x), Y: value(stmt.y) }),
      };
    case "spawnIn":
      return {
        type: "sp_spawn_in",
        id: stmt.id,
        fields: { SCENE: stmt.scene, NODE: stmt.node },
        ...spawnState(stmt.values),
      };
    case "changeScene":
      return {
        type: stmt.transition ? "sp_change_scene_with" : "sp_change_scene",
        id: stmt.id,
        ...(stmt.transition && { fields: { TRANSITION: stmt.transition } }),
        inputs: {
          SCENE:
            stmt.to && stmt.to.kind !== "text"
              ? {
                  shadow: sceneMenu(""),
                  ...(stmt.to.kind !== "hole" && { block: exprBlock(stmt.to) }),
                }
              : { shadow: sceneMenu(stmt.to?.value ?? stmt.scene) },
        },
      };
  }
}

const spawnState = (values: FieldInit[] = [], inputs: BlockState["inputs"] = {}) => ({
  ...(values.length && { extraState: { values: values.map((v) => v.name) } satisfies SpawnExtra }),
  inputs: {
    ...inputs,
    ...Object.fromEntries(values.map((v) => [`VALUE_${v.name}`, value(v.value)])),
  },
});

let optionalFunctions = new Map<string, { required: number; max: number }>();

function callBlock(expr: Extract<Expr, { kind: "call" }>): BlockState {
  const optional = optionalFunctions.get(expr.name);
  const arity = Math.max(optional?.max ?? 0, expr.args.length);
  const extra: CallExtra = {
    name: expr.name,
    arity,
    ...(optional && { required: optional.required }),
  };
  return {
    type: "sp_call",
    id: expr.id,
    extraState: extra,
    inputs: Object.fromEntries(
      expr.args.map((arg, i) => {
        const set = builtins[expr.name]?.takes?.[i];
        return [`ARG${i}`, set ? valueIn(arg, set) : value(arg)];
      }),
    ),
  };
}

const MEMBERS = new Set(["sp_class_field", "sp_method", "sp_constructor"]);

export const MISSING = {
  hat: "sp_missing_hat",
  statement: "sp_missing_statement",
  value: "sp_missing_value",
} as const;

export function extensionType(extension: string, block: string) {
  return `ext:${extension}:${block}`;
}

export function parseExtensionType(type: string) {
  const match = /^ext:(.+):([^:]+)$/.exec(type);
  return match ? { extension: match[1]!, block: match[2]! } : undefined;
}

function argInputs(args: Expr[]) {
  return Object.fromEntries(args.map((arg, i) => [`ARG${i}`, value(arg)]));
}

export function exprBlock(expr: Expr): BlockState {
  switch (expr.kind) {
    case "number":
      return { type: "sp_number", id: expr.id, fields: { NUM: expr.value } };
    case "text":
      return { type: "sp_text", id: expr.id, fields: { TEXT: expr.value } };
    case "boolean":
      return { type: "sp_boolean", id: expr.id, fields: { BOOL: String(expr.value) } };
    case "var":
      return { type: "sp_var", id: expr.id, fields: { NAME: expr.name } };
    case "binary": {
      const { terms, ops, ids } = binaryChain(expr);
      if (terms.length <= 2)
        return {
          type: "sp_binary",
          id: expr.id,
          fields: { OP: expr.op },
          inputs: { LEFT: value(expr.left), RIGHT: value(expr.right) },
        };
      const fields: Record<string, string> = { OP: ops[0]! };
      const inputs: Record<string, ConnectionState> = {
        LEFT: value(terms[0]),
        RIGHT: value(terms[1]),
      };
      for (let i = 2; i < terms.length; i++) {
        fields[`OP${i}`] = ops[i - 1]!;
        inputs[`ARG${i}`] = value(terms[i]);
      }
      const extra: BinaryExtra = { terms: terms.length, ids };
      return { type: "sp_binary", id: expr.id, fields, inputs, extraState: extra };
    }
    case "unary":
      return {
        type: "sp_unary",
        id: expr.id,
        fields: { OP: expr.op },
        inputs: { OPERAND: value(expr.operand) },
      };
    case "conditional":
      return {
        type: "sp_conditional",
        id: expr.id,
        inputs: {
          CONDITION: value(expr.condition),
          THEN: value(expr.then),
          ELSE: value(expr.otherwise),
        },
      };
    case "call":
      return callBlock(expr);
    case "list": {
      const extra: ListExtra = { elementType: expr.elementType, count: expr.items.length };
      return {
        type: "sp_list",
        id: expr.id,
        extraState: extra,
        inputs: Object.fromEntries(expr.items.map((item, i) => [`ITEM${i}`, value(item)])),
      };
    }
    case "record": {
      const extra: RecordExtra = { name: expr.name, fields: expr.fields.map((f) => f.name) };
      return {
        type: "sp_record",
        id: expr.id,
        extraState: extra,
        inputs: Object.fromEntries(expr.fields.map((f) => [`FIELD_${f.name}`, value(f.value)])),
      };
    }
    case "field":
      return {
        type: "sp_field",
        id: expr.id,
        fields: { NAME: expr.name },
        inputs: { TARGET: value(expr.target) },
      };
    case "index":
      return {
        type: "sp_index",
        id: expr.id,
        inputs: { TARGET: value(expr.target), INDEX: value(expr.index) },
      };
    case "prop":
      return { type: "sp_prop", id: expr.id, fields: { NODE: expr.node, PROP: expr.name } };
    case "isA":
      return {
        type: "sp_is_a",
        id: expr.id,
        fields: { SCENE: expr.scene },
        inputs: { NODE: value(expr.node) },
      };
    case "extension":
      if (!findBlock(expr.extension, expr.block))
        return { type: MISSING.value, id: expr.id, extraState: { node: expr } };
      return {
        type: extensionType(expr.extension, expr.block),
        id: expr.id,
        fields: expr.fields,
        inputs: argInputs(expr.args),
      };
    case "new":
      return {
        type: "sp_new",
        id: expr.id,
        fields: { CLASS: expr.name },
        ...argsOf(expr.args, constructorArity(classes, expr.name)),
      };
    case "this":
      return { type: "sp_this", id: expr.id };
    case "parent":
      return { type: "sp_parent", id: expr.id };
    case "method": {
      const args = argsOf(expr.args, methodArity(classes, expr.name, false));
      return {
        type: "sp_method_value",
        id: expr.id,
        fields: { METHOD: expr.name },
        extraState: args.extraState,
        inputs: { TARGET: value(expr.target), ...args.inputs },
      };
    }
    case "static":
      return {
        type: "sp_static_field",
        id: expr.id,
        fields: { CLASS: expr.className, NAME: expr.name },
      };
    case "staticCall":
      return {
        type: "sp_static_value",
        id: expr.id,
        fields: { CLASS: expr.className, METHOD: expr.name },
        ...argsOf(expr.args, methodArity(classes, expr.name, true, expr.className)),
      };
    case "hole":
      // Holes only appear as shadows; see `value`.
      return { type: HOLE, id: expr.id };
  }
}

// Blockly's comment bubble starts at this size.
const COMMENT_WIDTH = 160;
const COMMENT_HEIGHT = 80;

export interface ReadResult {
  program: Program;
  layout: Layout;
  aliases: Map<string, string>;
  loose: string[];
}

export function stateToProgram(
  state: WorkspaceState,
  data: Pick<Program, "records" | "stores" | "comments"> = { records: [] },
): ReadResult {
  const tops = state.blocks?.blocks ?? [];
  const result = new Reader().read(tops);
  result.program.records = data.records;
  for (const script of result.program.scripts)
    if (tops.find((top) => top.id === script.id)?.disabledReasons?.includes(DISABLED))
      script.disabled = true;
  const comments = commentsLeft(tops, data.comments);
  if (comments) result.program.comments = comments;
  const notes: Record<string, string> = {};
  const noteViews: Record<string, NoteView> = {};
  eachBlock(tops, (block) => {
    const comment = block.icons?.comment;
    if (!block.id || !comment?.text?.trim()) return;
    notes[block.id] = comment.text;
    const view: NoteView = {};
    if (comment.pinned) view.open = true;
    const { width, height } = comment;
    if (width && height && (width !== COMMENT_WIDTH || height !== COMMENT_HEIGHT)) {
      view.width = Math.round(width);
      view.height = Math.round(height);
    }
    if (Object.keys(view).length) noteViews[block.id] = view;
  });
  if (Object.keys(notes).length) result.program.notes = notes;
  if (Object.keys(noteViews).length) result.program.noteViews = noteViews;
  if (data.stores?.length) result.program.stores = data.stores;
  return result;
}

/** The canvas can't show the text's loose comments. Those by a block that's gone go to the end. */
function commentsLeft(tops: BlockState[], comments: Program["comments"]): Program["comments"] {
  if (!comments) return undefined;
  const places = new Set<string | undefined>(["top", "end", "bottom"]);
  eachBlock(tops, (block) => places.add(block.id));
  const left: Record<string, string> = {};
  const lost: string[] = [];
  for (const [place, text] of Object.entries(comments))
    if (places.has(place.replace(/^(after|end):/, ""))) left[place] = text;
    else lost.push(text);
  if (lost.length) left.end = [left.end, ...lost].filter(Boolean).join("\n");
  return left;
}

/** The statements a saved block stands for: itself, or everything under an event. */
export function readStatements(state: BlockState): Stmt[] {
  return new Reader().statementsOf(state);
}

export function readExpr(state: BlockState): Expr {
  return new Reader().valueOf(state);
}

class Reader {
  private readonly aliases = new Map<string, string>();
  private readonly program: Program = { records: [], globals: [], functions: [], scripts: [] };
  private readonly layout: Layout = {};
  private readonly loose: string[] = [];

  read(tops: BlockState[]): ReadResult {
    for (const top of tops) {
      this.layout[top.id!] = { x: top.x ?? 0, y: top.y ?? 0 };
      if (top.type === MISSING.hat) {
        const event = (top.extraState as { node: Script["event"] }).node;
        this.program.scripts.push({ id: top.id!, event, body: this.stack(top) });
        continue;
      }
      const hat = parseExtensionType(top.type);
      const kind = hat && findBlock(hat.extension, hat.block)?.block.kind;
      // Only hats start scripts; any other extension block on its own is loose like the rest.
      if (hat && (!kind || kind === "hat")) {
        this.program.scripts.push({
          id: top.id!,
          event: { kind: "extension", ...hat, fields: (top.fields ?? {}) as ExtensionFields },
          body: this.stack(top),
        });
        continue;
      }
      switch (top.type) {
        case "sp_when_started":
          this.program.scripts.push({
            id: top.id!,
            event: { kind: "started" },
            body: this.stack(top),
          });
          break;
        case "sp_when_key":
          this.program.scripts.push({
            id: top.id!,
            event: {
              kind: "key",
              key: String(top.fields?.KEY ?? "Space"),
              ...(top.fields?.WHEN === "released" && { up: true }),
            },
            body: this.stack(top),
          });
          break;
        case "sp_when_cloned":
          this.program.scripts.push({
            id: top.id!,
            event: { kind: "cloned" },
            body: this.stack(top),
          });
          break;
        case "sp_when_frame":
          this.program.scripts.push({
            id: top.id!,
            event: { kind: "frame" },
            body: this.stack(top),
          });
          break;
        case "sp_when_subscene_starts":
          this.program.scripts.push({
            id: top.id!,
            event: { kind: "subsceneStarted" },
            body: this.stack(top),
          });
          break;
        case "sp_when_signal":
        case "sp_when_copy_signal": {
          const { params, filter } = (top.extraState ?? { params: [] }) as SignalExtra;
          const node = String(top.fields?.NODE ?? "");
          // Without the copy it would read as a signal of one node.
          const copy: Param[] =
            top.type === "sp_when_copy_signal" && params[0]?.type.kind !== "instance"
              ? [{ name: "copy", type: types.instance(identifierOf(node)) }]
              : [];
          this.program.scripts.push({
            id: top.id!,
            event: {
              kind: "signal",
              node,
              signal: String(top.fields?.SIGNAL ?? ""),
              params: [...copy, ...params],
              ...(filter &&
                top.fields?.FILTER !== ANY && { filter: String(top.fields?.FILTER ?? "") }),
            },
            body: this.stack(top),
          });
          break;
        }
        case "sp_class": {
          const { extends: parent, abstract } = (top.extraState ?? {}) as ClassExtra;
          (this.program.classes ??= []).push({
            id: top.id!,
            name: String(top.fields?.NAME ?? ""),
            ...(parent && { extends: parent }),
            ...(abstract && { abstract }),
            members: this.members(top),
          });
          break;
        }
        case "sp_global": {
          const {
            type,
            public: isPublic,
            static: isStatic,
            saved,
            storage,
          } = (top.extraState ?? {}) as LetExtra;
          this.program.globals.push({
            kind: "let",
            id: top.id!,
            name: String(top.fields?.NAME ?? ""),
            value: this.value(top, "VALUE"),
            ...(type && { type }),
            ...(isPublic && { public: true }),
            ...(isStatic && { static: true }),
            ...(saved && { saved: true }),
            ...(saved && storage && { storage }),
          });
          break;
        }
        case "sp_function": {
          const extra = top.extraState as FunctionExtra;
          if (extra.inputs) this.layout[top.id!]!.inputs = extra.inputs;
          this.program.functions.push({
            id: top.id!,
            name: String(top.fields?.NAME ?? ""),
            params: extra.params,
            returns: extra.returns,
            body: this.stack(top),
          });
          break;
        }
        default: {
          const { id: _, x: _x, y: _y, ...loose } = top;
          this.layout[top.id!]!.loose = loose;
          this.loose.push(top.id!);
        }
      }
    }
    return {
      program: this.program,
      layout: this.layout,
      aliases: this.aliases,
      loose: this.loose,
    };
  }

  valueOf(block: BlockState): Expr {
    return this.expr(block);
  }

  statementsOf(block: BlockState): Stmt[] {
    const kind = parseExtensionType(block.type);
    const hat = kind
      ? findBlock(kind.extension, kind.block)?.block.kind === "hat"
      : block.type.startsWith("sp_when_");
    return hat ? this.stack(block) : this.chain({ ...block, next: undefined });
  }

  private members(hat: BlockState): ClassMember[] {
    const members: ClassMember[] = [];
    for (let block = hat.next?.block; block; block = block.next?.block) {
      const id = block.id!;
      const name = String(block.fields?.NAME ?? "");
      const modifiers = parseModifiers(String(block.fields?.MODIFIERS ?? ""));
      const extra = block.extraState as FunctionExtra | undefined;
      if (block.type === "sp_class_field") {
        const start = this.value(block, "VALUE");
        members.push({
          kind: "field",
          id,
          name,
          type: JSON.parse(String(block.fields?.TYPE ?? '{"kind":"number"}')) as Type,
          ...(start.kind !== "hole" && { value: start }),
          ...modifiers,
        });
      } else if (block.type === "sp_method") {
        members.push({
          kind: "method",
          id,
          name,
          params: extra?.params ?? [],
          returns: extra?.returns ?? { kind: "void" },
          body: this.body(block, "BODY"),
          ...modifiers,
          ...(extra?.abstract && { abstract: true }),
        });
      } else if (block.type === "sp_constructor") {
        members.push({
          kind: "constructor",
          id,
          params: extra?.params ?? [],
          body: this.body(block, "BODY"),
        });
      }
    }
    return members;
  }

  private stack(hat: BlockState): Stmt[] {
    return hat.next?.block ? this.chain(hat.next.block) : [];
  }

  private body(block: BlockState, input: string): Stmt[] {
    const first = block.inputs?.[input]?.block;
    return first ? this.chain(first) : [];
  }

  private chain(first: BlockState): Stmt[] {
    const stmts: Stmt[] = [];
    for (let block: BlockState | undefined = first; block; block = block.next?.block) {
      // A class member dropped among statements is bumped out by its block; until then, skip it.
      if (MEMBERS.has(block.type)) continue;
      const { disabled: _, ...stmt } = this.stmt(block);
      stmts.push(block.disabledReasons?.includes(DISABLED) ? { ...stmt, disabled: true } : stmt);
    }
    return stmts;
  }

  private args(block: BlockState): Expr[] {
    const args: Expr[] = [];
    for (let i = 0; block.inputs?.[`ARG${i}`]; i++) args.push(this.value(block, `ARG${i}`));
    return args;
  }

  private spawnValues(block: BlockState): { values?: FieldInit[] } {
    const names = (block.extraState as SpawnExtra | undefined)?.values ?? [];
    if (!names.length) return {};
    return { values: names.map((name) => ({ name, value: this.value(block, `VALUE_${name}`) })) };
  }

  private value(block: BlockState, input: string): Expr {
    const connection = block.inputs?.[input];
    if (connection?.block) return this.expr(connection.block);
    const shadow = connection?.shadow;
    const blank = shadow?.type === CHOICE && shadow.fields?.CHOICE === BLANK;
    if (shadow && !blank && LITERALS.has(shadow.type)) return this.expr(shadow);
    return { kind: "hole", id: shadow?.id ?? `${block.id}:${input}` };
  }

  private stmt(block: BlockState): Stmt {
    const id = block.id!;
    if (block.type === MISSING.statement) return (block.extraState as { node: Stmt }).node;
    const ext = parseExtensionType(block.type);
    if (ext) {
      const fields = (block.fields ?? {}) as ExtensionFields;
      return {
        kind: "extension",
        id,
        ...ext,
        fields,
        args: this.args(block),
        body: this.body(block, "BODY"),
        ...(findBlock(ext.extension, ext.block)?.block.catch && {
          catchBody: this.body(block, "CATCH"),
        }),
      };
    }
    const field = (name: string) => String(block.fields?.[name] ?? "");
    switch (block.type) {
      case "sp_let": {
        const { type } = (block.extraState ?? {}) as LetExtra;
        return {
          kind: "let",
          id,
          name: field("NAME"),
          value: this.value(block, "VALUE"),
          ...(type && { type }),
        };
      }
      case "sp_set":
        return { kind: "set", id, name: field("NAME"), value: this.value(block, "VALUE") };
      case "sp_set_field":
        return {
          kind: "setField",
          id,
          target: this.value(block, "TARGET"),
          name: field("NAME"),
          value: this.value(block, "VALUE"),
        };
      case "sp_set_index":
        return {
          kind: "setIndex",
          id,
          target: this.value(block, "TARGET"),
          index: this.value(block, "INDEX"),
          value: this.value(block, "VALUE"),
        };
      case "sp_call_statement": {
        const extra = block.extraState as CallExtra;
        const callId = extra.callId ?? `${id}:call`;
        this.aliases.set(callId, id);
        return { kind: "expr", id, expr: this.call(block, callId) };
      }
      case "sp_set_static":
        return {
          kind: "setStatic",
          id,
          className: field("CLASS"),
          name: field("NAME"),
          value: this.value(block, "VALUE"),
        };
      case "sp_super":
        return { kind: "super", id, args: this.argList(block) };
      case "sp_method_call":
      case "sp_static_call": {
        const callId = (block.extraState as ArgsExtra).callId ?? `${id}:call`;
        this.aliases.set(callId, id);
        const type = block.type === "sp_method_call" ? "sp_method_value" : "sp_static_value";
        return { kind: "expr", id, expr: this.expr({ ...block, type, id: callId }) };
      }
      case "sp_set_prop":
        return {
          kind: "setProp",
          id,
          node: field("NODE"),
          name: field("PROP"),
          value: this.value(block, "VALUE"),
        };
      case "sp_shake":
        return {
          kind: "nodeCall",
          id,
          node: field("NODE"),
          name: "shake",
          args: [this.value(block, "STRENGTH"), this.value(block, "SECONDS")],
        };
      case "sp_node_call":
        return { kind: "nodeCall", id, node: field("NODE"), name: field("METHOD") };
      case "sp_tween":
      case "sp_tween_wait": {
        const ease = field("EASE") || "easeOut";
        return {
          kind: "tween",
          id,
          node: field("NODE"),
          name: field("PROP"),
          to: this.value(block, "TO"),
          seconds: this.value(block, "SECONDS"),
          ease: ease as Ease,
          wait: block.type === "sp_tween_wait",
        };
      }
      case "sp_eval":
        return { kind: "expr", id, expr: this.value(block, "VALUE") };
      case "sp_if": {
        const { hasElse } = block.extraState as IfExtra;
        return {
          kind: "if",
          id,
          condition: this.value(block, "CONDITION"),
          thenBody: this.body(block, "THEN"),
          elseBody: hasElse ? this.body(block, "ELSE") : [],
        };
      }
      case "sp_while":
        return {
          kind: "while",
          id,
          condition: this.value(block, "CONDITION"),
          body: this.body(block, "BODY"),
        };
      case "sp_repeat":
        return {
          kind: "repeat",
          id,
          times: this.value(block, "TIMES"),
          body: this.body(block, "BODY"),
        };
      case "sp_for_each":
        return {
          kind: "forEach",
          id,
          item: field("ITEM"),
          list: this.value(block, "LIST"),
          body: this.body(block, "BODY"),
        };
      case "sp_count":
        return {
          kind: "count",
          id,
          item: field("ITEM"),
          mode: field("MODE") as CountMode,
          from: this.value(block, "FROM"),
          to: this.value(block, "TO"),
          body: this.body(block, "BODY"),
        };
      case "sp_forever":
        return { kind: "forever", id, body: this.body(block, "BODY") };
      case "sp_break":
        return { kind: "break", id };
      case "sp_continue":
        return { kind: "continue", id };
      case "sp_return": {
        const { hasValue } = block.extraState as ReturnExtra;
        return { kind: "return", id, ...(hasValue && { value: this.value(block, "VALUE") }) };
      }
      case "sp_clone":
        return { kind: "clone", id, ...(field("NODE") !== SELF && { node: field("NODE") }) };
      case "sp_delete_clone":
        return { kind: "deleteClone", id };
      case "sp_comment":
        return { kind: "comment", id, text: field("TEXT") };
      case "sp_next_subscene":
        return { kind: "subscene", id, action: "next" };
      case "sp_restart_subscene":
        return { kind: "subscene", id, action: "restart" };
      case "sp_switch_subscene":
        return { kind: "switchSubscene", id, to: this.value(block, "TO") };
      case "sp_switch_subscene_with":
        return {
          kind: "switchSubscene",
          id,
          to: this.value(block, "TO"),
          transition: String(field("TRANSITION") || "fade"),
        };
      case "sp_start_sound":
      case "sp_play_sound":
        return {
          kind: "playSound",
          id,
          sound: this.value(block, "SOUND"),
          wait: block.type === "sp_play_sound",
        };
      case "sp_stop_sound":
        return { kind: "stopSound", id, sound: this.value(block, "SOUND") };
      case "sp_spawn":
        return {
          kind: "spawn",
          id,
          scene: String(field("SCENE") ?? ""),
          x: this.value(block, "X"),
          y: this.value(block, "Y"),
          ...this.spawnValues(block),
        };
      case "sp_spawn_in":
        return {
          kind: "spawnIn",
          id,
          scene: String(field("SCENE") ?? ""),
          node: String(field("NODE") ?? ""),
          ...this.spawnValues(block),
        };
      case "sp_change_scene":
      case "sp_change_scene_with": {
        const transition =
          block.type === "sp_change_scene_with"
            ? { transition: String(field("TRANSITION") || "fade") }
            : {};
        const connection = block.inputs?.SCENE;
        if (connection?.block) {
          return {
            kind: "changeScene",
            id,
            scene: "",
            to: this.expr(connection.block),
            ...transition,
          };
        }
        const menu = connection?.shadow?.fields?.SCENE;
        return {
          kind: "changeScene",
          id,
          scene: typeof menu === "string" ? menu : "",
          ...transition,
        };
      }
      default:
        throw new Error(`Unknown statement block: ${block.type}`);
    }
  }

  private argList(block: BlockState): Expr[] {
    const { arity } = (block.extraState ?? { arity: 0 }) as ArgsExtra;
    return Array.from({ length: arity }, (_, i) => this.value(block, `ARG${i}`));
  }

  private call(block: BlockState, id: string): Extract<Expr, { kind: "call" }> {
    const extra = block.extraState as CallExtra;
    const args = Array.from({ length: extra.arity }, (_, i) => this.value(block, `ARG${i}`));
    if (extra.required !== undefined)
      while (args.length > extra.required && args.at(-1)!.kind === "hole") args.pop();
    return { kind: "call", id, name: extra.name, args };
  }

  private expr(block: BlockState): Expr {
    const id = block.id!;
    if (block.type === MISSING.value) return (block.extraState as { node: Expr }).node;
    const ext = parseExtensionType(block.type);
    if (ext) {
      const fields = (block.fields ?? {}) as ExtensionFields;
      return { kind: "extension", id, ...ext, fields, args: this.args(block) };
    }
    const field = (name: string) => block.fields?.[name];
    switch (block.type) {
      case "sp_number":
        return { kind: "number", id, value: Number(field("NUM") ?? 0) };
      case "sp_text":
        return { kind: "text", id, value: String(field("TEXT") ?? "") };
      case "sp_color":
        return { kind: "text", id, value: String(field("COLOR") ?? "#000000") };
      case CHOICE:
        return { kind: "text", id, value: String(field("CHOICE") ?? "") };
      case "sp_boolean":
        return { kind: "boolean", id, value: field("BOOL") === "true" };
      case "sp_var":
        return { kind: "var", id, name: String(field("NAME") ?? "") };
      case "sp_binary": {
        const extra = (block.extraState ?? { terms: 2 }) as BinaryExtra;
        if (extra.terms <= 2)
          return {
            kind: "binary",
            id,
            op: field("OP") as BinaryOp,
            left: this.value(block, "LEFT"),
            right: this.value(block, "RIGHT"),
          };
        const terms = [this.value(block, "LEFT"), this.value(block, "RIGHT")];
        const ops = [field("OP") as BinaryOp];
        for (let i = 2; i < extra.terms; i++) {
          terms.push(this.value(block, `ARG${i}`));
          ops.push(field(`OP${i}`) as BinaryOp);
        }
        const tree = chainTree(id, terms, ops, extra.ids);
        const alias = (e: Expr) => {
          if (e.kind !== "binary" || terms.includes(e)) return;
          if (e.id !== id) this.aliases.set(e.id, id);
          alias(e.left);
          alias(e.right);
        };
        alias(tree);
        return tree;
      }
      case "sp_unary":
        return {
          kind: "unary",
          id,
          op: field("OP") as Extract<Expr, { kind: "unary" }>["op"],
          operand: this.value(block, "OPERAND"),
        };
      case "sp_conditional":
        return {
          kind: "conditional",
          id,
          condition: this.value(block, "CONDITION"),
          // oxlint-disable-next-line unicorn/no-thenable -- `then` is the tree's branch field, never awaited
          then: this.value(block, "THEN"),
          otherwise: this.value(block, "ELSE"),
        };
      case "sp_call":
        return this.call(block, id);
      case "sp_list": {
        const extra = block.extraState as ListExtra;
        return {
          kind: "list",
          id,
          elementType: extra.elementType,
          items: Array.from({ length: extra.count }, (_, i) => this.value(block, `ITEM${i}`)),
        };
      }
      case "sp_record": {
        const extra = block.extraState as RecordExtra;
        return {
          kind: "record",
          id,
          name: extra.name,
          fields: extra.fields.map((name) => ({ name, value: this.value(block, `FIELD_${name}`) })),
        };
      }
      case "sp_field":
        return {
          kind: "field",
          id,
          target: this.value(block, "TARGET"),
          name: String(field("NAME") ?? ""),
        };
      case "sp_index":
        return {
          kind: "index",
          id,
          target: this.value(block, "TARGET"),
          index: this.value(block, "INDEX"),
        };
      case "sp_is_a":
        return {
          kind: "isA",
          id,
          node: this.value(block, "NODE"),
          scene: String(field("SCENE") ?? ""),
        };
      case "sp_prop":
        return {
          kind: "prop",
          id,
          node: String(field("NODE") ?? ""),
          name: String(field("PROP") ?? ""),
        };
      case "sp_new":
        return { kind: "new", id, name: String(field("CLASS") ?? ""), args: this.argList(block) };
      case "sp_this":
        return { kind: "this", id };
      case "sp_parent":
        return { kind: "parent", id };
      case "sp_method_value":
        return {
          kind: "method",
          id,
          target: this.value(block, "TARGET"),
          name: String(field("METHOD") ?? ""),
          args: this.argList(block),
        };
      case "sp_static_field":
        return {
          kind: "static",
          id,
          className: String(field("CLASS") ?? ""),
          name: String(field("NAME") ?? ""),
        };
      case "sp_static_value":
        return {
          kind: "staticCall",
          id,
          className: String(field("CLASS") ?? ""),
          name: String(field("METHOD") ?? ""),
          args: this.argList(block),
        };
      default:
        throw new Error(`Unknown value block: ${block.type}`);
    }
  }
}

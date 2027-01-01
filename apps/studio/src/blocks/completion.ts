import {
  arityOf,
  BUILTIN_RECORDS,
  builtins,
  findBlock,
  extensions,
  findExtension,
  isTrusted,
  keyOptions,
  knownValues,
  optionSet,
  matchKey,
  type ArgDefinition,
  type BlockDefinition,
  type BlockKind,
  type Extension,
  describeType,
  eventParams,
  assignable,
  sameType,
  SELF,
  types,
  type CheckResult,
  type ClassMember,
  type Expr,
  type FunctionDecl,
  type Program,
  type SceneInfo,
  type SceneNodeInfo,
  type Stmt,
  type Type,
  type VisibleVariable,
} from "@sprocket/lang";
import { classMembers, classStatements, classTop, classValues, type InClass } from "./classes.ts";
import { compose, inQuotes } from "./compose.ts";
import { copyEvents, copyFields, setCopyFields } from "./copySignals.ts";
import { appWords, blockDoc, type DescribedBlock } from "./descriptions.ts";
import { callCategory, type Category } from "./palette.ts";
import {
  extensionType,
  HOLE,
  lineage,
  sceneMenu,
  subsceneMenu,
  soundMenu,
  busMenu,
  BUS_CALLS,
  menuFor,
  BLANK,
  choiceMenu,
  type BlockState,
  type ConnectionState,
  ANY,
} from "./serialize.ts";
import type { InputSource } from "./variables.ts";
import { kept } from "../hot.ts";
import { MODIFIERS, modifierOfPath } from "../project/model.ts";
import { freshVariableName, typeLabel, typeWords } from "../project/refactor.ts";

export type Point =
  | { kind: "value"; parentId: string; input: string }
  | { kind: "statement"; position: string }
  | { kind: "top" };

export interface Completion {
  key: string;
  label: string;
  detail: string;
  doc: string;
  category: Category | "literal";
  group?: string;
  subgroup?: string;
  tier: 0 | 1 | 2 | 3;
  block?: BlockState;
  syntax?: string[];
  keywords?: string[];
  action?: "function" | "variable" | "record" | "storage";
  color?: string;
  requires?: { id: string; name: string };
  /** What goes in each () of the label, in order, for screen readers. */
  slots?: string[];
  /** Found by searching but left out of the browse list, like game blocks in a page. */
  searchOnly?: boolean;
  /** Goes on the canvas by itself, even when picked for a place in a script. */
  loose?: boolean;
  /** One pick of a block's dropdowns (which node, property, scene or sound): browsing lists only the first. */
  pickOf?: string;
}

export type Recency = readonly string[];

const hole = (): ConnectionState => ({ shadow: { type: HOLE } });
const num = (value = 0): ConnectionState => ({
  shadow: { type: "sp_number", fields: { NUM: value } },
});
const txt = (value = ""): ConnectionState => ({
  shadow: { type: "sp_text", fields: { TEXT: value } },
});
const keyMenu = (name: string): ConnectionState => ({
  shadow: choiceMenu(name, { kind: "key" }),
});
const bus = (name = "Music"): ConnectionState => ({ shadow: busMenu(name) });
const enabledExtensions = kept(import.meta.hot, "enabledExtensions", () => ({
  source: (): string[] => [],
}));

export function setEnabledExtensions(source: () => string[]) {
  enabledExtensions.source = source;
}

export const projectExtensions = () => enabledExtensions.source();

function extensionBlocks(
  kinds: BlockKind[],
  fits: (block: BlockDefinition) => boolean = () => true,
) {
  const enabled = new Set(enabledExtensions.source());
  const available = [
    ...[...enabled].flatMap((id) => findExtension(id) ?? []),
    ...extensions().filter((e) => !enabled.has(e.id) && isTrusted(e)),
  ];
  return available.flatMap((extension) =>
    extension.blocks
      .filter((block) => kinds.includes(block.kind) && fits(block))
      .map((block) => {
        const completion = extensionCompletion(extension, block);
        if (extension.core || enabled.has(extension.id)) return completion;
        return {
          ...completion,
          requires: { id: extension.id, name: extension.name },
        };
      }),
  );
}

function extensionCompletion(extension: Extension, block: BlockDefinition): Completion {
  const args = Object.entries(block.args ?? {});
  const slot = (name: string) => {
    const i = args.findIndex(([n]) => n === name);
    return i >= 0 ? `ARG${i}` : name;
  };
  return {
    key: `ext:${extension.id}:${block.opcode}`,
    label: block.text.replace(/\[[A-Z0-9_]+\]/g, "()"),
    slots: [...block.text.matchAll(/\[([A-Z0-9_]+)\]/g)].map((m) =>
      m[1]!.toLowerCase().replaceAll("_", " "),
    ),
    detail: block.returns
      ? describeType(block.returns)
      : block.kind === "hat"
        ? "event handler"
        : "statement",
    doc: block.doc,
    category: extension.core ? "control" : "extension",
    ...(extension.color && { color: extension.color }),
    ...(block.aliases && { keywords: block.aliases }),
    tier: 2,
    block: {
      type: extensionType(extension.id, block.opcode),
      fields: Object.fromEntries(
        Object.entries(block.fields ?? {}).map(([name, f]) => [name, f.default]),
      ),
      inputs: Object.fromEntries(args.map(([name, arg], i) => [`ARG${i}`, slotForArg(name, arg)])),
    },
    syntax: [block.text.replace(/\[([A-Z0-9_]+)\]/g, (_, name: string) => `{${slot(name)}}`)],
  };
}

const slotFor = (type: Type | undefined): ConnectionState =>
  type?.kind === "number"
    ? num()
    : type?.kind === "text" || type?.kind === "color"
      ? txt()
      : (menuFor(type) ?? hole());

/** An extension's input: a menu of its options, its default, or what its type starts as. */
const slotForArg = (name: string, arg: ArgDefinition): ConnectionState =>
  arg.options
    ? {
        shadow: choiceMenu(String(arg.default ?? arg.options[0]?.value ?? BLANK), {
          kind: "options",
          name: name.toLowerCase(),
          options: arg.options,
        }),
      }
    : ((takesAny(arg.type) && typeof arg.default === "string" ? undefined : startOf(arg.default)) ??
      slotFor(arg.type));

// A number box turns into a text box when someone types text, but never the other way: a text
// default would make 3 the text "3".
const takesAny = (type: Type) => type.kind === "union" || type.kind === "any";

const startOf = (value: ArgDefinition["default"]): ConnectionState | undefined =>
  typeof value === "number"
    ? num(value)
    : typeof value === "boolean"
      ? filled({ type: "sp_boolean", fields: { BOOL: String(value) } })
      : typeof value === "string" && value
        ? txt(value)
        : undefined;
const filled = (block: BlockState): ConnectionState => ({ shadow: { type: HOLE }, block });

const BUILTIN_SLOTS: Record<string, ConnectionState[]> = {
  print: [txt("Hello!")],
  wait: [num(1)],
  round: [num(0)],
  floor: [num(0)],
  mathAbs: [num(0)],
  mathMin: [num(1), num(10)],
  mathMax: [num(1), num(10)],
  mathSqrt: [num(9)],
  mathSin: [num(0)],
  mathCos: [num(0)],
  random: [num(1), num(10)],
  keyDown: [keyMenu("Space")],
  keyPressTime: [keyMenu("Space")],
  removeAt: [hole(), num(0)],
  setVolume: [bus(), num(100)],
  changeVolume: [bus(), num(-10)],
  volumeOf: [bus()],
  muteBus: [bus()],
  unmuteBus: [bus()],
  busMuted: [bus()],
  setCursor: [{ shadow: choiceMenu("pointer", { kind: "cursor" }) }],
  copyText: [txt("Hello!")],
  confirm: [txt("Are you sure?")],
  ask: [txt("What's your name?")],
  hitStop: [num(0.1)],
  linkValue: [txt("query")],
  hasUrlParam: [txt("query")],
  setUrlParam: [txt("query"), txt("cats")],
  deleteUrlParam: [txt("query")],
  indexOf: [hole(), hole()],
  joinItems: [hole(), txt(", ")],
  splitText: [txt("a,b"), txt(",")],
  upperCase: [txt("Hello!")],
  lowerCase: [txt("Hello!")],
  trimText: [txt(" Hello! ")],
  sliceText: [txt("Hello!"), num(0), num(4)],
  replaceText: [txt("Hello!"), txt("l"), txt("L")],
  linkWith: [txt("query"), txt("cats")],
  storageGet: [hole(), txt("score"), hole()],
  storagePut: [hole(), txt("score"), hole()],
  storageDelete: [hole(), txt("score")],
  storageHas: [hole(), txt("score")],
};
// A bus block starts on the project's first bus after Master, like Music.
function slotsFor(name: string, scene: SceneInfo): ConnectionState[] {
  if (name === "setCursorImage" || name === "widthOf" || name === "heightOf") {
    const set = builtins[name]!.takes![0]!;
    const first = knownValues(set, scene)[0];
    return [{ shadow: choiceMenu(first?.value || BLANK, set, first?.label) }];
  }
  const slots = BUILTIN_SLOTS[name] ?? [];
  if (!BUS_CALLS.has(name) || !scene.buses) return slots;
  const first = scene.buses.find((b) => b !== "Master") ?? scene.buses[0] ?? "Master";
  return [bus(first), ...slots.slice(1)];
}

const varBlock = (name: string, saved = false): BlockState => ({
  type: "sp_var",
  fields: { NAME: name },
  ...(saved && { extraState: { saved: true } }),
});

function callBlock(
  name: string,
  arity: number,
  statement: boolean,
  args: BlockState[] = [],
  slots: ConnectionState[] = BUILTIN_SLOTS[name] ?? [],
) {
  const inputs = Object.fromEntries(
    Array.from({ length: arity }, (_, i) => [
      `ARG${i}`,
      args[i] ? filled(args[i]) : (slots[i] ?? hole()),
    ]),
  );
  return {
    type: statement ? "sp_call_statement" : "sp_call",
    extraState: { name, arity },
    inputs,
  };
}

export function functionLabel(decl: FunctionDecl) {
  return `${decl.name}(${decl.params.map((p) => (p.default === undefined ? p.name : `${p.name}?`)).join(", ")})`;
}

function functionCall(decl: FunctionDecl, statement: boolean): BlockState {
  const { required, max } = arityOf(decl.params);
  // Optional inputs start empty, so leaving them alone uses the default.
  const slots = decl.params.slice(0, required).map((p) => slotFor(p.type));
  const block = callBlock(decl.name, max, statement, [], slots);
  return required < max ? { ...block, extraState: { ...block.extraState, required } } : block;
}

function binaryBlock(op: string, operand: () => ConnectionState): BlockState {
  return { type: "sp_binary", fields: { OP: op }, inputs: { LEFT: operand(), RIGHT: operand() } };
}

interface Want {
  accepts(type: Type): boolean;
  describe: string;
  exact?: Type;
}

const exactly = (type: Type): Want => ({
  accepts: (t) => t.kind !== "void" && assignable(type, t),
  describe: describeType(type),
  exact: type,
});
const anyValue: Want = { accepts: (t) => t.kind !== "void", describe: "a value" };
const anyList: Want = { accepts: (t) => t.kind === "list", describe: "a list" };
const anyRecord: Want = {
  accepts: (t) => t.kind === "record" || t.kind === "instance",
  describe: "a record or object",
};

type Node =
  | { kind: "stmt"; node: Stmt; owner: Owner }
  | { kind: "expr"; node: Expr; owner: Owner; statementId: string };

type Owner = (
  | { kind: "function"; decl: FunctionDecl }
  | { kind: "script"; inputs?: Inputs }
  | { kind: "global" }
) & { inClass?: InClass };

/** What an event or function hands the blocks in it. */
interface Inputs {
  names: string[];
  from: InputSource;
}

const inputsNamed = (from: InputSource, params: { name: string }[]): Inputs => ({
  names: params.map((p) => p.name),
  from,
});

const scriptOwner = (script: Program["scripts"][number]): Owner => ({
  kind: "script",
  inputs: inputsNamed("event", eventParams(script.event)),
});

/** Marks the inputs of the event or function here, so those variables have its color. */
function inputColored(items: Completion[], inputs?: Inputs): Completion[] {
  if (!inputs?.names.length) return items;
  const { names, from } = inputs;
  const isInput = (block?: BlockState) =>
    block?.type === "sp_var" && names.includes(String(block.fields?.NAME));
  const mark = (block: BlockState): BlockState => ({
    ...block,
    ...(isInput(block) && { extraState: { from } }),
    ...(block.inputs && {
      inputs: Object.fromEntries(
        Object.entries(block.inputs).map(([name, input]) => [
          name,
          input.block ? { ...input, block: mark(input.block) } : input,
        ]),
      ),
    }),
    ...(block.next?.block && { next: { ...block.next, block: mark(block.next.block) } }),
  });
  return items.map((c) =>
    c.block ? { ...c, block: mark(c.block), ...(isInput(c.block) && { category: from }) } : c,
  );
}

const inputsOf = (owner: Owner): Inputs | undefined =>
  owner.kind === "script"
    ? owner.inputs
    : owner.kind === "function"
      ? inputsNamed("function", owner.decl.params)
      : undefined;

function indexProgram(program: Program): Map<string, Node> {
  const index = new Map<string, Node>();
  const visitExpr = (expr: Expr, owner: Owner, statementId: string) => {
    index.set(expr.id, { kind: "expr", node: expr, owner, statementId });
    for (const child of childExprs(expr)) visitExpr(child, owner, statementId);
  };
  const visitStmts = (stmts: Stmt[], owner: Owner) => {
    for (const stmt of stmts) {
      index.set(stmt.id, { kind: "stmt", node: stmt, owner });
      for (const child of stmtExprs(stmt)) visitExpr(child, owner, stmt.id);
      for (const nested of stmtBodies(stmt)) visitStmts(nested, owner);
    }
  };
  visitStmts(program.globals, { kind: "global" });
  for (const decl of program.functions) visitStmts(decl.body, { kind: "function", decl });
  for (const script of program.scripts) visitStmts(script.body, scriptOwner(script));
  for (const decl of program.classes ?? [])
    for (const member of decl.members) {
      const owner = memberOwner(decl.name, member);
      if (member.kind === "field") {
        if (member.value) visitExpr(member.value, owner, member.id);
      } else visitStmts(member.body, owner);
    }
  return index;
}

export function enclosingStatements(program: Program): Map<string, string> {
  const result = new Map<string, string>();
  for (const [id, node] of indexProgram(program)) {
    result.set(id, node.kind === "stmt" ? id : node.statementId);
  }
  return result;
}

function childExprs(expr: Expr): Expr[] {
  switch (expr.kind) {
    case "binary":
      return [expr.left, expr.right];
    case "unary":
      return [expr.operand];
    case "conditional":
      return [expr.condition, expr.then, expr.otherwise];
    case "call":
    case "extension":
    case "new":
    case "staticCall":
      return expr.args;
    case "method":
      return [expr.target, ...expr.args];
    case "list":
      return expr.items;
    case "record":
      return expr.fields.map((f) => f.value);
    case "field":
      return [expr.target];
    case "index":
      return [expr.target, expr.index];
    case "isA":
      return [expr.node];
    default:
      return [];
  }
}

function stmtExprs(stmt: Stmt): Expr[] {
  switch (stmt.kind) {
    case "let":
    case "set":
      return [stmt.value];
    case "setField":
      return [stmt.target, stmt.value];
    case "setIndex":
      return [stmt.target, stmt.index, stmt.value];
    case "setProp":
    case "setStatic":
      return [stmt.value];
    case "super":
      return stmt.args;
    case "expr":
      return [stmt.expr];
    case "if":
    case "while":
      return [stmt.condition];
    case "repeat":
      return [stmt.times];
    case "count":
      return [stmt.from, stmt.to];
    case "forEach":
      return [stmt.list];
    case "return":
      return stmt.value ? [stmt.value] : [];
    case "forever":
    case "break":
    case "continue":
    case "clone":
    case "deleteClone":
    case "comment":
    case "subscene":
      return [];
    case "nodeCall":
      return stmt.args ?? [];
    case "changeScene":
      return stmt.to ? [stmt.to] : [];
    case "switchSubscene":
      return [stmt.to];
    case "playSound":
    case "stopSound":
      return [stmt.sound];
    case "spawn":
      return [stmt.x, stmt.y, ...(stmt.values ?? []).map((v) => v.value)];
    case "spawnIn":
      return (stmt.values ?? []).map((v) => v.value);
    case "tween":
      return [stmt.to, stmt.seconds];
    case "extension":
      return stmt.args;
  }
}

function stmtBodies(stmt: Stmt): Stmt[][] {
  switch (stmt.kind) {
    case "if":
      return [stmt.thenBody, stmt.elseBody];
    case "while":
    case "repeat":
    case "count":
    case "forEach":
    case "forever":
    case "extension":
      return [stmt.body];
    default:
      return [];
  }
}

function callParamWant(
  program: Program,
  checked: CheckResult,
  call: Extract<Expr, { kind: "call" }>,
  index: number,
): Want {
  const decl = program.functions.find((f) => f.name === call.name);
  if (decl) {
    const param = decl.params[index];
    return param ? exactly(param.type) : anyValue;
  }
  const builtin = builtins[call.name];
  if (!builtin) return anyValue;
  // Builtins only describe themselves through `check`, so ask it about each candidate type.
  const known = call.args.map((arg) => checked.types.get(arg.id));
  return {
    describe: builtin.params[index] ?? "a value",
    accepts: (type) => {
      const fills = [types.number, types.text, types.boolean, types.list(type)];
      const others = known.map((t, i) => (i === index ? [type] : t ? [t] : fills));
      return combinations(others).some((args) => typeof builtin.check(args) !== "string");
    },
  };
}

function combinations(options: Type[][]): Type[][] {
  return options.reduce<Type[][]>(
    (acc, choices) => acc.flatMap((prefix) => choices.map((c) => [...prefix, c])),
    [[]],
  );
}

function recordFieldType(program: Program, record: Type | undefined, field: string) {
  if (record?.kind === "instance")
    for (const decl of lineage(program.classes ?? [], record.name))
      for (const m of decl.members)
        if (m.kind === "field" && !m.static && m.name === field) return m.type;
  if (record?.kind !== "record") return undefined;
  return program.records.find((r) => r.name === record.name)?.fields.find((f) => f.name === field)
    ?.type;
}

/** An empty `and` or `or` takes any value, but only true or false where a condition holds it. */
function logicWant(program: Program, node: Expr, parent: Node): Want {
  const stmt = parent.kind === "expr" ? indexProgram(program).get(parent.statementId)?.node : null;
  const holds = (expr: Expr): boolean =>
    expr.id === node.id ||
    (expr.kind === "binary" &&
      (expr.op === "and" || expr.op === "or") &&
      (holds(expr.left) || holds(expr.right)));
  const inCondition = (stmt?.kind === "if" || stmt?.kind === "while") && holds(stmt.condition);
  return inCondition ? exactly(types.boolean) : anyValue;
}

function wantFor(
  program: Program,
  checked: CheckResult,
  parent: Node,
  input: string,
  scope: VisibleVariable[],
  scene: SceneInfo,
): Want {
  const typeOf = (expr: Expr) => checked.types.get(expr.id);
  const optional = (type: Type | undefined) => (type ? exactly(type) : anyValue);
  const node = parent.node;
  switch (node.kind) {
    case "let":
      return node.type ? exactly(node.type) : anyValue;
    case "set":
      return optional(scope.find((v) => v.name === node.name)?.type);
    case "setField":
      return input === "TARGET"
        ? anyRecord
        : optional(recordFieldType(program, typeOf(node.target), node.name));
    case "setProp":
      return optional(scene.nodes[node.node]?.props[node.name]);
    case "tween":
      return exactly(types.number);
    case "setIndex": {
      if (input === "TARGET") return anyList;
      if (input === "INDEX") return exactly(types.number);
      const list = typeOf(node.target);
      return optional(list?.kind === "list" ? list.element : undefined);
    }
    case "if":
    case "while":
      return exactly(types.boolean);
    case "repeat":
    case "count":
      return exactly(types.number);
    case "forEach":
      return anyList;
    case "return":
      return parent.owner.kind === "function" ? exactly(parent.owner.decl.returns) : anyValue;
    case "expr":
      return node.expr.kind === "call"
        ? callParamWant(program, checked, node.expr, Number(input.slice(3)))
        : anyValue;
    case "call":
      return callParamWant(program, checked, node, Number(input.slice(3)));
    case "extension": {
      const args = Object.values(findBlock(node.extension, node.block)?.block.args ?? {});
      const arg = args[Number(input.slice(3))];
      return arg ? exactly(arg.type) : anyValue;
    }
    case "binary": {
      const other = typeOf(input === "LEFT" ? node.right : node.left);
      switch (node.op) {
        case "+":
          return other?.kind === "number" || other?.kind === "text"
            ? exactly(other)
            : {
                accepts: (t) => t.kind === "number" || t.kind === "text",
                describe: "a number or text",
              };
        case "==":
        case "!=":
          return optional(other);
        case "<":
        case ">":
        case "<=":
        case ">=":
          return other?.kind === "text" ? exactly(types.text) : exactly(types.number);
        case "and":
        case "or":
          return other && other.kind !== "any" ? exactly(other) : logicWant(program, node, parent);
        default:
          return exactly(types.number);
      }
    }
    case "unary":
      return exactly(
        node.op === "not" ? types.union(types.boolean, types.number, types.text) : types.number,
      );
    case "conditional":
      if (input === "CONDITION") return exactly(types.boolean);
      return optional(typeOf(input === "THEN" ? node.otherwise : node.then));
    case "list":
      return exactly(node.elementType);
    case "record": {
      const field = input.slice("FIELD_".length);
      return optional(recordFieldType(program, types.record(node.name), field));
    }
    case "field":
      return anyRecord;
    case "index":
      return input === "INDEX"
        ? exactly(types.number)
        : { accepts: (t) => t.kind === "list" || t.kind === "text", describe: "a list or text" };
    default:
      return anyValue;
  }
}

export interface CompletionSet {
  heading: string;
  items: Completion[];
  composes?: {
    /** Whether every member the code reads or sets exists, as far as types tell. */
    resolves: (block: BlockState) => boolean;
    scene: SceneInfo;
    fits: "value" | "statement" | "any";
    scope: string[];
    classes: string[];
    values: Completion[];
    inputs?: Inputs;
    /** The slot takes only true or false, so a number typed there starts a comparison. */
    boolean?: boolean;
  };
}

const NO_SCENE: SceneInfo = { nodes: {} };

export function completionsAt(
  program: Program,
  checked: CheckResult,
  point: Point,
  scene: SceneInfo = NO_SCENE,
): CompletionSet {
  if (point.kind === "top") {
    const items = everything(program, scene);
    return {
      heading: "All blocks",
      items,
      composes: {
        resolves: resolver(program, shared(program), scene),
        scene,
        classes: classNames(program),
        fits: "any",
        scope: shared(program).map((v) => v.name),
        values: values(program, shared(program), anyValue, scene),
      },
    };
  }
  const index = indexProgram(program);

  if (point.kind === "statement") {
    const scope = checked.scopes.get(point.position) ?? [];
    // Blockly ids can contain ":" themselves, so only the last one splits off the slot.
    const colon = point.position.lastIndexOf(":");
    const ownerId = colon < 0 ? point.position : point.position.slice(0, colon);
    const slot = colon < 0 ? "" : point.position.slice(colon + 1);
    const decl = program.classes?.find(
      (c) => c.id === ownerId || (slot === "after" && c.members.some((m) => m.id === ownerId)),
    );
    if (decl) return { heading: `Add to ${decl.name}`, items: classMembers(decl) };
    const owner = ownerOf(program, index, ownerId);
    return {
      heading: "Add a block",
      items: inputColored(grouped(statements(program, scope, owner, scene)), inputsOf(owner)),
      composes: {
        inputs: inputsOf(owner),
        resolves: resolver(program, scope, scene, owner.inClass),
        scene,
        classes: classNames(program),
        fits: "statement",
        scope: scope.map((v) => v.name),
        values: values(program, scope, anyValue, scene, owner.inClass),
      },
    };
  }

  const parent = index.get(point.parentId);
  // A block not yet under a "when" or "define" isn't in the program, so nothing narrows the slot.
  if (!parent) {
    const scope = shared(program);
    const items = values(program, scope, anyValue, scene);
    return {
      heading: "Fill this slot",
      items: grouped(items),
      composes: {
        resolves: resolver(program, scope, scene),
        scene,
        classes: classNames(program),
        fits: "value",
        scope: scope.map((v) => v.name),
        values: items,
      },
    };
  }
  const statementId = parent.kind === "stmt" ? parent.node.id : parent.statementId;
  const scope = checked.scopes.get(statementId) ?? [];
  const want = wantFor(program, checked, parent, point.input, scope, scene);
  const inputs = inputsOf(parent.owner);
  const items = inputColored(
    grouped(values(program, scope, want, scene, parent.owner.inClass)),
    inputs,
  );
  return {
    heading: `Needs ${want.describe}`,
    items,
    composes: {
      inputs,
      resolves: resolver(program, scope, scene, parent.owner.inClass),
      scene,
      classes: classNames(program),
      fits: "value",
      scope: scope.map((v) => v.name),
      values: values(program, scope, anyValue, scene),
      boolean: want.exact?.kind === "boolean",
    },
  };
}

function resolver(
  program: Program,
  scope: VisibleVariable[],
  scene: SceneInfo,
  inClass?: InClass,
): (block: BlockState) => boolean {
  const records = [...BUILTIN_RECORDS, ...(scene.records ?? []), ...program.records];
  const hasField = (type: Type | undefined, field: string) => {
    if (type?.kind === "any") return true;
    if (type?.kind === "record")
      return !!records.find((r) => r.name === type.name)?.fields.some((f) => f.name === field);
    return !!recordFieldType(program, type, field);
  };
  const ok = (block: BlockState): boolean => {
    const name = String(block.fields?.NAME ?? "");
    if (block.type === "sp_prop" || block.type === "sp_set_prop") {
      const node = String(block.fields?.NODE);
      const info = scene.nodes[node === SELF ? (scene.self ?? node) : node];
      if (info && !(String(block.fields?.PROP) in info.props)) return false;
    } else if (block.type === "sp_field" || block.type === "sp_set_field") {
      const { block: target, shadow } = block.inputs?.TARGET ?? {};
      if (!target && shadow?.type === "sp_text") return false;
      if (target?.type === "sp_this")
        return !!inClass && !inClass.static && hasField(types.instance(inClass.name), name);
      if (target?.type === "sp_var") {
        const type = scope.find((v) => v.name === target.fields?.NAME)?.type;
        if (!hasField(type, name)) return false;
      }
    }
    return (
      Object.values(block.inputs ?? {}).every((input) => !input.block || ok(input.block)) &&
      (!block.next?.block || ok(block.next.block))
    );
  };
  return ok;
}

const classNames = (program: Program) => (program.classes ?? []).map((c) => c.name);

function shared(program: Program): VisibleVariable[] {
  return [
    ...(program.stores ?? []).map((s) => ({
      name: s.name,
      type: types.store(s.value),
      constant: true,
    })),
    ...program.globals.map((g) => ({
      name: g.name,
      type: g.type ?? types.number,
      constant: false,
    })),
  ];
}

function everything(program: Program, scene: SceneInfo): Completion[] {
  const scope = shared(program);
  // Something that gives back a value is a value block here, not a statement.
  const items = [
    ...topLevel(program, scene),
    classTop(program),
    ...values(program, scope, anyValue, scene),
    ...statements(program, scope, { kind: "script" }, scene),
  ];
  const seen = new Set<string>();
  return grouped(items.filter((c) => !seen.has(c.key) && seen.add(c.key)));
}

export function slotWantsBoolean(
  program: Program,
  checked: CheckResult,
  parentId: string,
  input: string,
  index = indexProgram(program),
): boolean {
  const parent = index.get(parentId);
  if (!parent) return false;
  const statementId = parent.kind === "stmt" ? parent.node.id : parent.statementId;
  const scope = checked.scopes.get(statementId) ?? [];
  const want = wantFor(program, checked, parent, input, scope, NO_SCENE);
  return want.exact?.kind === "boolean";
}

export { indexProgram };

function memberOwner(className: string, member: ClassMember): Owner {
  const inClass: InClass = {
    name: className,
    static: member.kind !== "constructor" && member.static,
    inConstructor: member.kind === "constructor",
  };
  return member.kind === "method"
    ? { kind: "function", decl: member, inClass }
    : member.kind === "field"
      ? { kind: "global", inClass }
      : { kind: "script", inputs: inputsNamed("function", member.params), inClass };
}

function ownerOf(program: Program, index: Map<string, Node>, id: string): Owner {
  const decl = program.functions.find((f) => f.id === id);
  if (decl) return { kind: "function", decl };
  for (const c of program.classes ?? []) {
    const member = c.members.find((m) => m.id === id);
    if (member) return memberOwner(c.name, member);
  }
  const script = program.scripts.find((s) => s.id === id);
  if (script) return scriptOwner(script);
  return index.get(id)?.owner ?? { kind: "script" };
}

export function callForms(program: Program, name: string) {
  const decl = program.functions.find((f) => f.name === name);
  if (decl) return { value: decl.returns.kind !== "void", statement: true };
  if (!builtins[name]) return { value: false, statement: false };
  const returns = returnTypes(name);
  return {
    value: returns.some((t) => t.kind !== "void"),
    statement: returns.some((t) => t.kind === "void"),
  };
}

function returnTypes(name: string): Type[] {
  const builtin = builtins[name]!;
  const fills = [
    types.number,
    types.text,
    types.boolean,
    types.list(types.number),
    types.list(types.text),
    types.store(types.any),
  ];
  const found: Type[] = [];
  for (const args of combinations(builtin.params.map(() => fills))) {
    const result = builtin.check(args);
    if (typeof result !== "string" && !found.some((t) => sameType(t, result))) found.push(result);
  }
  return found;
}

function values(
  program: Program,
  scope: VisibleVariable[],
  want: Want,
  scene: SceneInfo,
  inClass?: InClass,
): Completion[] {
  const out: Completion[] = [];
  const add = (c: Completion) => out.push(c);
  out.push(...classValues(program, scope, (t) => want.accepts(t), inClass));
  out.push(...copyFields(scene, scope, (t) => want.accepts(t)));

  for (const [nodeName, node] of sceneNodes(scene)) {
    const shown = nodeName === SELF ? "myself" : nodeName;
    for (const [prop, type] of Object.entries(node.props)) {
      if (!want.accepts(type)) continue;
      add({
        key: `prop:${nodeName}.${prop}`,
        label: `${propWords(prop)} of ${shown}`,
        detail: describeType(type),
        doc: `The \`${prop}\` of ${shown} (${node.type}).`,
        category: "node",
        ...modifierGroup(prop, memberPath(nodeName, prop, scene)),
        tier: 1,
        pickOf: `prop:${prop}`,
        block: { type: "sp_prop", fields: { NODE: nodeName, PROP: prop } },
      });
    }
  }

  if (want.accepts(types.boolean))
    for (const name of prefabsFirst(scene))
      add({
        key: `isA:${name}`,
        label: `() is prefab of ${name}`,
        detail: "boolean",
        doc: blockDoc("sp_is_a"),
        keywords: [
          `isPrefabOf(other, ${name})`,
          "is a",
          "isA",
          "instance of",
          "instanceof",
          "touching",
          "which node",
        ],
        category: "control",
        tier: 1,
        pickOf: "isA",
        block: { type: "sp_is_a", fields: { SCENE: name }, inputs: { NODE: hole() } },
        ...(!scene.game && { searchOnly: true }),
      });

  for (const v of scope) {
    if (want.accepts(v.type)) {
      const saved =
        v.type.kind === "store" || !!program.globals.find((g) => g.name === v.name)?.saved;
      add({
        key: `var:${v.name}`,
        label: v.name,
        detail: describeType(v.type),
        doc:
          v.type.kind === "store"
            ? "Saved data. It's still there the next time the app runs."
            : v.constant
              ? "The current item of a “for each” loop."
              : saved
                ? "A saved variable. It keeps its value the next time the app runs."
                : "A variable.",
        category: "variable",
        ...scriptMember(program, v, scene),
        tier: 0,
        block: varBlock(v.name, saved),
      });
    }
    if (v.type.kind === "record") {
      const record = program.records.find((r) => r.name === (v.type as { name: string }).name);
      for (const field of record?.fields ?? []) {
        if (!want.accepts(field.type)) continue;
        add({
          key: `field:${v.name}.${field.name}`,
          label: `${v.name}.${field.name}`,
          detail: describeType(field.type),
          doc: `The \`${field.name}\` field of \`${v.name}\`.`,
          category: "variable",
          tier: 0,
          block: {
            type: "sp_field",
            fields: { NAME: field.name },
            inputs: { TARGET: filled(varBlock(v.name)) },
          },
        });
      }
    }
    if (v.type.kind === "list") {
      if (want.accepts(v.type.element)) {
        add({
          key: `index:${v.name}`,
          label: `${v.name}[()]`,
          detail: describeType(v.type.element),
          doc: `An item of \`${v.name}\` by position. The first item is at 0.`,
          category: "variable",
          tier: 0,
          block: { type: "sp_index", inputs: { TARGET: filled(varBlock(v.name)), INDEX: num() } },
        });
      }
      if (want.accepts(types.number)) {
        add({
          key: `length:${v.name}`,
          label: `length(${v.name})`,
          detail: "number",
          doc: `How many items are in \`${v.name}\`.`,
          category: "list",
          tier: 0,
          block: callBlock("length", 1, false, [varBlock(v.name)]),
        });
      }
    }
  }

  for (const decl of program.functions) {
    if (decl.returns.kind === "void" || !want.accepts(decl.returns)) continue;
    add({
      key: `fn:${decl.name}`,
      label: functionLabel(decl),
      detail: describeType(decl.returns),
      doc: "A function in this project.",
      category: "function",
      tier: 1,
      block: functionCall(decl, false),
    });
  }

  const literal = (
    key: string,
    label: string,
    type: Type,
    category: Completion["category"],
    block: BlockState,
    doc: string,
  ) => {
    if (want.accepts(type))
      add({
        key,
        label,
        detail: describeType(type),
        doc,
        keywords: [typeLabel(type), ...typeWords(type)],
        category,
        tier: 2,
        block,
      });
  };
  literal(
    "lit:number",
    "number",
    types.number,
    "literal",
    { type: "sp_number", fields: { NUM: 0 } },
    "A number you type in.",
  );
  literal(
    "lit:text",
    "“text”",
    types.text,
    "literal",
    { type: "sp_text", fields: { TEXT: "" } },
    "Text you type in.",
  );
  literal(
    "lit:true",
    "true",
    types.boolean,
    "operator",
    { type: "sp_boolean", fields: { BOOL: "true" } },
    'Means "yes".',
  );
  literal(
    "lit:false",
    "false",
    types.boolean,
    "operator",
    { type: "sp_boolean", fields: { BOOL: "false" } },
    'Means "no".',
  );

  const ops: [string, string, Type, () => ConnectionState, string, string[]][] = [
    ["+", "() + ()", types.number, num, "Add two numbers.", ["plus", "add"]],
    ["-", "() − ()", types.number, num, "Subtract.", ["-", "minus", "subtract"]],
    ["*", "() × ()", types.number, num, "Multiply.", ["*", "times", "multiply"]],
    ["/", "() / ()", types.number, num, "Divide.", ["÷", "divide"]],
    ["%", "() mod ()", types.number, num, "The remainder after dividing.", ["%", "remainder"]],
    ["&", "() bit and ()", types.number, num, "The bits set in both numbers.", ["&", "bitwise"]],
    ["|", "() bit or ()", types.number, num, "The bits set in either number.", ["|", "bitwise"]],
    [
      "^",
      "() bit xor ()",
      types.number,
      num,
      "The bits set in one number but not both.",
      ["^", "bitwise"],
    ],
    [
      "<<",
      "() bit shift left ()",
      types.number,
      num,
      "Moves the bits left, doubling once per step.",
      ["<<", "bitwise"],
    ],
    [
      ">>",
      "() bit shift right ()",
      types.number,
      num,
      "Moves the bits right, halving once per step.",
      [">>", "bitwise"],
    ],
    ["+", "join () + ()", types.text, txt, "Join two texts into one.", ["concat"]],
    [
      "==",
      "() = ()",
      types.boolean,
      hole,
      "Whether two values are the same.",
      ["=", "==", "===", "equals"],
    ],
    [
      "!=",
      "() ≠ ()",
      types.boolean,
      hole,
      "Whether two values are different.",
      ["!=", "!==", "not equal"],
    ],
    ["<", "() < ()", types.boolean, num, "Less than.", ["less"]],
    [">", "() > ()", types.boolean, num, "Greater than.", ["greater", "more"]],
    ["<=", "() ≤ ()", types.boolean, num, "Less than or equal to.", ["<=", "at most"]],
    [">=", "() ≥ ()", types.boolean, num, "Greater than or equal to.", [">=", "at least"]],
    [
      "and",
      "<> and <>",
      types.boolean,
      hole,
      "True when both are true. With other values: the second, or the first when it's empty or 0.",
      ["&&"],
    ],
    [
      "or",
      "<> or <>",
      types.boolean,
      hole,
      "True when either expression is true. For non-boolean expressions, returns the first value if it's not empty or 0, otherwise the second value.",
      ["||"],
    ],
  ];
  for (const [op, label, type, operand, doc, keywords] of ops) {
    if (!want.accepts(type)) continue;
    add({
      key: `op:${label}`,
      label,
      detail: describeType(type),
      doc,
      category: "operator",
      tier: 2,
      block: binaryBlock(op, operand),
      keywords,
    });
  }
  // A slot for something else gets the same blocks, starting with its type.
  if (want.exact && !want.accepts(types.boolean))
    for (const [op, doc, keyword] of [
      ["and", "The second value, or the first when it's empty or 0.", "&&"],
      ["or", "The first value, or the second when the first is empty or 0.", "||"],
    ] as const)
      add({
        key: `op:${op}:value`,
        label: `() ${op} ()`,
        detail: want.describe,
        doc,
        category: "operator",
        tier: 2,
        block: binaryBlock(
          op,
          want.exact.kind === "number" ? num : want.exact.kind === "text" ? txt : hole,
        ),
        keywords: [keyword],
      });
  literal(
    "op:not",
    "not <>",
    types.boolean,
    "operator",
    { type: "sp_unary", fields: { OP: "not" }, inputs: { OPERAND: hole() } },
    "Flips true and false.",
  );
  literal(
    "op:conditional",
    "if <> then () else ()",
    types.any,
    "operator",
    {
      type: "sp_conditional",
      inputs: { CONDITION: hole(), THEN: hole(), ELSE: hole() },
    },
    blockDoc("sp_conditional"),
  );
  literal(
    "op:negate",
    "− ()",
    types.number,
    "operator",
    { type: "sp_unary", fields: { OP: "negate" }, inputs: { OPERAND: num() } },
    "The negative of a number.",
  );

  for (const c of extensionBlocks(["reporter"], (b) => !!b.returns && want.accepts(b.returns)))
    add(c);

  for (const [name, builtin] of Object.entries(builtins)) {
    if (name.startsWith("storage") && !program.stores?.length) continue;
    if (!returnTypes(name).some((t) => t.kind !== "void" && want.accepts(t))) continue;
    add({
      key: `builtin:${name}`,
      label: BUILTIN_LABELS[name]
        ? appWords(BUILTIN_LABELS[name], scene.app)
        : `${name}(${builtin.params.join(", ")})`,
      ...(BUILTIN_LABELS[name] ? { slots: builtin.params } : wordForm(name, builtin.params)),
      detail: returnTypes(name).map(describeType).join(" or "),
      doc: builtin.doc,
      ...(BUILTIN_ALIASES[name] && { keywords: BUILTIN_ALIASES[name] }),
      category: callCategory(name),
      tier: 2,
      block: callBlock(name, builtin.params.length, false, [], slotsFor(name, scene)),
      ...(name.startsWith("subscene") && !scene.subscenes?.length && { searchOnly: true }),
    });
  }

  // `contains` checks lists too, so Text has a block of its own that starts with two texts.
  if (want.accepts(types.boolean))
    add({
      key: "builtin:contains:text",
      label: "() contains ()?",
      slots: ["text", "part"],
      detail: "boolean",
      doc: "Whether a text has another text in it.",
      keywords: ["includes", "text contains", "string contains", "has text", "substring", "find"],
      category: callCategory("contains"),
      group: "Operators",
      subgroup: "Text",
      tier: 2,
      block: callBlock("contains", 2, false, [], [txt("Hello!"), txt("ell")]),
    });

  const listTypes =
    want.exact?.kind === "list" ? [want.exact] : [types.list(types.number), types.list(types.text)];
  for (const type of listTypes) {
    if (type.kind !== "list" || !want.accepts(type)) continue;
    add({
      key: `list:${describeType(type)}`,
      label: `new ${describeType(type)}`,
      detail: describeType(type),
      doc: blockDoc("sp_list"),
      category: "list",
      tier: 2,
      block: {
        type: "sp_list",
        extraState: { elementType: type.element, count: 1 },
        inputs: { ITEM0: slotFor(type.element) },
      },
    });
  }

  for (const record of program.records) {
    if (!want.accepts(types.record(record.name))) continue;
    add({
      key: `record:${record.name}`,
      label: `new ${record.name}`,
      detail: record.name,
      doc: `A new \`${record.name}\` with every field filled in.`,
      category: "list",
      tier: 1,
      block: {
        type: "sp_record",
        extraState: { name: record.name, fields: record.fields.map((f) => f.name) },
        inputs: Object.fromEntries(record.fields.map((f) => [`FIELD_${f.name}`, slotFor(f.type)])),
      },
    });
  }
  return out;
}

// A modifier's props are its own blocks, in its own category: `physics.velocity.x` reads
// "physics velocity.x", as its block does.
const propWords = (prop: string) => (modifierOfPath(prop) ? prop.replace(".", " ") : prop);
const modifierGroup = (prop: string, path: string) => {
  const modifier = modifierOfPath(prop);
  return modifier
    ? { group: modifier, subgroup: "Properties", keywords: [path, prop, modifier.toLowerCase()] }
    : { keywords: [path] };
};

/** How code reads a node's member: `Store.userName`. */
const memberPath = (node: string, member: string, scene: SceneInfo) =>
  `${node === SELF ? (scene.game ? "this" : "self") : node}.${member}`;

// A game script is a class in code, so its own variables read `this.score` there.
const scriptMember = (program: Program, v: VisibleVariable, scene: SceneInfo) =>
  scene.self && scene.game && program.globals.some((g) => g.name === v.name)
    ? { keywords: [`this.${v.name}`] }
    : {};

function sceneNodes(scene: SceneInfo): [string, SceneNodeInfo][] {
  const own = scene.self ? scene.nodes[scene.self] : undefined;
  return [...(own ? [[SELF, own] as [string, SceneNodeInfo]] : []), ...Object.entries(scene.nodes)];
}

// Prefabs are made for spawning and checking, so they're offered before other scenes.
const prefabsFirst = (scene: SceneInfo) => [...(scene.prefabs ?? []), ...(scene.scenes ?? [])];

// `print "hi"`, as the block reads, beside the `print("hi")` its label has.
const wordForm = (name: string, params: string[]) =>
  params.length === 1 ? { syntax: [`${name} {ARG0}`] } : {};

// Blocks a 2D scene browses; a page finds them only by searching.
const GAME_CONTROL = new Set(["clone", "deleteClone"]);

function statements(
  program: Program,
  scope: VisibleVariable[],
  owner: Owner,
  scene: SceneInfo,
): Completion[] {
  const out: Completion[] = [];
  const add = (c: Omit<Completion, "detail"> & { detail?: string }) =>
    out.push({ detail: "statement", ...c });
  out.push(...classStatements(program, scope, owner.inClass));
  out.push(...setCopyFields(scene, scope));

  for (const [nodeName, node] of sceneNodes(scene)) {
    const shown = nodeName === SELF ? "myself" : nodeName;
    const props = Object.keys(node.props);
    for (const [prop, type] of Object.entries(node.props)) {
      // A vector is set one number at a time.
      if (props.some((other) => other.startsWith(`${prop}.`))) continue;
      const choices = node.choices?.[prop];
      add({
        key: `setProp:${nodeName}.${prop}`,
        label: `set ${propWords(prop)} of ${shown} to ()`,
        detail: describeType(type),
        doc: blockDoc("sp_set_prop"),
        category: "node",
        ...modifierGroup(prop, memberPath(nodeName, prop, scene)),
        tier: 1,
        pickOf: `setProp:${prop}`,
        block: {
          type: "sp_set_prop",
          fields: { NODE: nodeName, PROP: prop },
          inputs: {
            VALUE: choices?.[0]
              ? { shadow: choiceMenu(choices[0], optionSet(prop, choices)) }
              : slotFor(type),
          },
        },
      });
    }
    const numbers = Object.keys(node.props).filter((p) => node.props[p]!.kind === "number");
    const prop = numbers.includes("opacity") ? "opacity" : numbers[0];
    for (const wait of prop ? [false, true] : []) {
      const call = `${wait ? "await " : ""}tween(${nodeName === SELF ? "this" : nodeName}, { ${prop}: 0 }, 1, "easeOut")`;
      add({
        key: `tween:${nodeName}${wait ? ":wait" : ""}`,
        label: `tween ${prop} of ${shown} to () in () secs${wait ? " and wait" : ""}`,
        doc: blockDoc(wait ? "sp_tween_wait" : "sp_tween"),
        keywords: [call, "glide", "fade", "slide", "animate", "ease", "lerp", "smooth"],
        category: "node",
        tier: 1,
        pickOf: `tween:${wait}`,
        block: {
          type: wait ? "sp_tween_wait" : "sp_tween",
          fields: { NODE: nodeName, PROP: prop!, EASE: "easeOut" },
          inputs: { TO: num(0), SECONDS: num(1) },
        },
      });
    }
    for (const method of node.methods ?? []) {
      if (node.methodParams?.[method] && !(method in METHOD_BLOCKS)) continue;
      const own = METHOD_BLOCKS[method];
      add({
        key: `nodeCall:${nodeName}.${method}`,
        label: own ? own.label(shown) : `${method} ${shown}`,
        doc: blockDoc(own?.type ?? "sp_node_call"),
        keywords: [
          `${memberPath(nodeName, method, scene)}()`,
          ...(METHOD_ALIASES[node.type]?.[method] ?? METHOD_ALIASES["*"]?.[method] ?? []),
        ],
        category: "node",
        tier: 1,
        pickOf: `nodeCall:${method}`,
        block: own
          ? { type: own.type, fields: { NODE: nodeName }, inputs: own.inputs }
          : { type: "sp_node_call", fields: { NODE: nodeName, METHOD: method } },
      });
    }
  }

  for (const name of scene.scenes ?? []) {
    const game = !scene.pages?.includes(name);
    add({
      key: `changeScene:${name}`,
      label: scene.app
        ? `change page to ${name}`
        : game
          ? `change scene to ${name}`
          : `open page ${name}`,
      doc: blockDoc(game ? "sp_change_scene" : "open_page", scene.app),
      keywords: game
        ? [
            `loadScene("${name}")`,
            "changeScene",
            "switch scene",
            "go to scene",
            "start scene",
            "next level",
          ]
        : [`openPage("${name}")`, "go to page", "switch page", "navigate", "show page"],
      category: "control",
      tier: 1,
      pickOf: `changeScene:${game}`,
      block: { type: "sp_change_scene", inputs: { SCENE: { shadow: sceneMenu(name) } } },
    });
  }

  const subscenes: [string, string, string, BlockState, string[]][] = [
    [
      "next",
      appWords("next subscene", scene.app),
      blockDoc("sp_next_subscene", scene.app),
      { type: "sp_next_subscene" },
      ["subscenes.next()", "next level", "level complete", "advance", "next room"],
    ],
    [
      "restart",
      appWords("restart subscene", scene.app),
      blockDoc("sp_restart_subscene", scene.app),
      { type: "sp_restart_subscene" },
      ["subscenes.restart()", "restart level", "try again", "retry", "respawn"],
    ],
    ...(scene.subscenes ?? [""]).map((name): [string, string, string, BlockState, string[]] => [
      `switch:${name}`,
      appWords(name ? `switch to subscene ${name}` : "switch to subscene ()", scene.app),
      blockDoc("sp_switch_subscene", scene.app),
      { type: "sp_switch_subscene", inputs: { TO: { shadow: subsceneMenu(name) } } },
      ["subscenes.switchTo()", "go to level", "level select", "change state", "menu"],
    ]),
  ];
  for (const [key, label, doc, block, keywords] of subscenes)
    add({
      key: `subscene:${key}`,
      label,
      doc,
      keywords,
      category: "control",
      tier: 1,
      block,
      ...(!scene.game && { searchOnly: true }),
    });
  // Transitions only draw on game stages so far.
  if (scene.game) {
    const keywords = ["transition", "slide", "morph", "iris", "wipe", "animate"];
    for (const name of scene.subscenes ?? [""])
      add({
        key: `subscene:switchWith:${name}`,
        label: `switch to subscene ${name || "()"} with transition`,
        doc: blockDoc("sp_switch_subscene_with"),
        keywords: ["subscenes.switchTo(, { transition })", ...keywords],
        category: "control",
        tier: 1,
        pickOf: "subscene:switchWith",
        block: {
          type: "sp_switch_subscene_with",
          fields: { TRANSITION: "fade" },
          inputs: { TO: { shadow: subsceneMenu(name) } },
        },
      });
    for (const name of (scene.scenes ?? []).filter((n) => !scene.pages?.includes(n)))
      add({
        key: `changeSceneWith:${name}`,
        label: `change scene to ${name} with transition`,
        doc: blockDoc("sp_change_scene_with"),
        keywords: [`loadScene("${name}", { transition })`, ...keywords],
        category: "control",
        tier: 1,
        pickOf: "changeSceneWith",
        block: {
          type: "sp_change_scene_with",
          fields: { TRANSITION: "fade" },
          inputs: { SCENE: { shadow: sceneMenu(name) } },
        },
      });
  }
  for (const name of prefabsFirst(scene).slice(0, scene.prefabs?.length || 1))
    add({
      key: `spawn:${name}`,
      label: `spawn prefab ${name} at x: () y: ()`,
      syntax: [
        `spawn prefab ${name} at x: {X} y: {Y}`,
        `spawn prefab ${name} at x {X} y {Y}`,
        `spawn ${name} at x: {X} y: {Y}`,
        `spawn ${name} at x {X} y {Y}`,
      ],
      doc: blockDoc("sp_spawn"),
      keywords: [`spawn("${name}")`, "instantiate", "create", "add child", "place", "make"],
      category: "control",
      tier: 1,
      block: {
        type: "sp_spawn",
        fields: { SCENE: name },
        inputs: { X: num(0), Y: num(0) },
      },
      ...(!scene.game && { searchOnly: true }),
    });
  const holder = sceneNodes(scene).find(([, node]) => node.methods?.includes("clear"))?.[0];
  for (const name of holder ? (scene.prefabs ?? []) : []) {
    const values = Object.entries(scene.spawnValues?.[name] ?? {});
    add({
      key: `spawn:in:${name}`,
      label: `spawn prefab ${name} in ()`,
      doc: blockDoc("sp_spawn_in"),
      keywords: [`spawn("${name}", node)`, "append", "add child", "list", "component", "row"],
      category: "control",
      tier: 1,
      block: {
        type: "sp_spawn_in",
        fields: { SCENE: name, NODE: holder! },
        ...(values.length && { extraState: { values: values.map(([v]) => v) } }),
        inputs: Object.fromEntries(values.map(([v, type]) => [`VALUE_${v}`, slotFor(type)])),
      },
    });
  }

  const sounds = (scene.self && scene.nodes[scene.self]?.sounds) || [];
  for (const name of sounds.length ? sounds : [""]) {
    const shown = name || "()";
    add({
      key: `sound:start:${name}`,
      pickOf: "sound:start",
      label: `start sound ${shown}`,
      doc: blockDoc("sp_start_sound"),
      keywords: ["this.audio.play()", "play sound", "sfx", "sound effect", "audio"],
      category: "sound",
      tier: 1,
      block: { type: "sp_start_sound", inputs: { SOUND: { shadow: soundMenu(name) } } },
      ...(!sounds.length && { searchOnly: true }),
    });
    add({
      key: `sound:wait:${name}`,
      pickOf: "sound:wait",
      label: `play sound ${shown} until done`,
      doc: blockDoc("sp_play_sound"),
      keywords: ["this.audio.playUntilDone()", "play sound and wait", "sfx", "audio"],
      category: "sound",
      tier: 1,
      block: { type: "sp_play_sound", inputs: { SOUND: { shadow: soundMenu(name) } } },
      ...(!sounds.length && { searchOnly: true }),
    });
    add({
      key: `sound:stop:${name}`,
      pickOf: "sound:stop",
      label: `stop sound ${shown}`,
      doc: blockDoc("sp_stop_sound"),
      keywords: ["this.audio.stop()", "stop music", "audio"],
      category: "sound",
      tier: 1,
      block: { type: "sp_stop_sound", inputs: { SOUND: { shadow: soundMenu(name) } } },
      ...(!sounds.length && { searchOnly: true }),
    });
  }

  add(createVariable(program));

  add({
    key: "top:storage",
    label: "Create storage…",
    detail: "saved data",
    keywords: ["make storage", "save data", "database", "kv", "persist", "localStorage"],
    doc: blockDoc("create_storage"),
    category: "variable",
    tier: 2,
    action: "storage",
  });

  for (const v of scope) {
    if (!v.constant) {
      add({
        key: `set:${v.name}`,
        label: `set ${v.name} to ()`,
        detail: describeType(v.type),
        doc: `Change \`${v.name}\`.`,
        category: "variable",
        ...scriptMember(program, v, scene),
        tier: 0,
        block: { type: "sp_set", fields: { NAME: v.name }, inputs: { VALUE: slotFor(v.type) } },
      });
    }
    if (v.type.kind === "record") {
      const record = program.records.find((r) => r.name === (v.type as { name: string }).name);
      for (const field of record?.fields ?? []) {
        add({
          key: `setField:${v.name}.${field.name}`,
          label: `set ${v.name}.${field.name} to ()`,
          detail: describeType(field.type),
          doc: `Change the \`${field.name}\` field of \`${v.name}\`.`,
          category: "variable",
          tier: 0,
          block: {
            type: "sp_set_field",
            fields: { NAME: field.name },
            inputs: { TARGET: filled(varBlock(v.name)), VALUE: slotFor(field.type) },
          },
        });
      }
    }
    if (v.type.kind === "list") {
      add({
        key: `push:${v.name}`,
        label: `push(${v.name}, ())`,
        doc: `Add an item to the end of \`${v.name}\`.`,
        category: "list",
        tier: 0,
        block: callBlock("push", 2, true, [varBlock(v.name)]),
      });
      add({
        key: `setIndex:${v.name}`,
        label: `set ${v.name}[()] to ()`,
        doc: `Change an item of \`${v.name}\`. The first item is at 0.`,
        category: "variable",
        tier: 0,
        block: {
          type: "sp_set_index",
          inputs: {
            TARGET: filled(varBlock(v.name)),
            INDEX: num(),
            VALUE: slotFor(v.type.element),
          },
        },
      });
    }
  }

  for (const decl of program.functions) {
    add({
      key: `fn:${decl.name}`,
      label: functionLabel(decl),
      detail: decl.returns.kind === "void" ? "statement" : describeType(decl.returns),
      doc: "A function in this project.",
      category: "function",
      tier: 1,
      block: functionCall(decl, true),
    });
  }

  add({
    key: "let",
    label: "let () = ()",
    detail: "variable, local",
    doc: blockDoc("sp_let"),
    category: "variable",
    tier: 2,
    syntax: ["let {NAME} = {VALUE}"],
    block: { type: "sp_let", fields: { NAME: "name" }, inputs: { VALUE: hole() } },
  });

  const control: [string, string, string, BlockState, string[]?][] = [
    [
      "if",
      "if <>",
      blockDoc("sp_if"),
      {
        type: "sp_if",
        extraState: { hasElse: false },
        inputs: { CONDITION: hole() },
      },
      ["if {CONDITION} then", "if {CONDITION}"],
    ],
    [
      "if-else",
      "if <> else",
      blockDoc("sp_if_else"),
      {
        type: "sp_if",
        extraState: { hasElse: true },
        inputs: { CONDITION: hole() },
      },
      ["if {CONDITION} then else", "if {CONDITION} else"],
    ],
    [
      "repeat",
      "repeat () times",
      blockDoc("sp_repeat"),
      { type: "sp_repeat", inputs: { TIMES: num(10) } },
      ["repeat {TIMES} times", "repeat {TIMES}"],
    ],
    [
      "while",
      "repeat while <>",
      blockDoc("sp_while"),
      { type: "sp_while", inputs: { CONDITION: hole() } },
      ["repeat while {CONDITION}", "while {CONDITION}"],
    ],
    [
      "forEach",
      "for each () in ()",
      blockDoc("sp_for_each"),
      { type: "sp_for_each", fields: { ITEM: "item" }, inputs: { LIST: hole() } },
      ["for each {ITEM} in {LIST}", "for {ITEM} of {LIST}", "for each {ITEM} of {LIST}"],
    ],
    [
      "count",
      "count () from () to ()",
      blockDoc("sp_count"),
      {
        type: "sp_count",
        fields: { ITEM: "i", MODE: "to" },
        inputs: { FROM: num(1), TO: num(10) },
      },
      ["count {ITEM} from {FROM} to {TO}", "for {ITEM} from {FROM} to {TO}"],
    ],
    ["forever", "forever", blockDoc("sp_forever"), { type: "sp_forever" }],
    ["break", "break", blockDoc("sp_break"), { type: "sp_break" }],
    ["continue", "continue", blockDoc("sp_continue"), { type: "sp_continue" }],
  ];
  if (scene.self) {
    control.push(
      [
        "clone",
        "create clone of myself",
        blockDoc("sp_clone"),
        { type: "sp_clone", fields: { NODE: SELF } },
      ],
      [
        "deleteClone",
        "delete this clone",
        blockDoc("sp_delete_clone"),
        { type: "sp_delete_clone" },
      ],
    );
  }
  for (const [key, label, doc, block, syntax] of control) {
    add({
      key: `control:${key}`,
      label,
      doc,
      category: "control",
      tier: 2,
      block,
      ...(syntax && { syntax }),
      ...(GAME_CONTROL.has(key) && !scene.game && { searchOnly: true }),
    });
  }

  const returns = owner.kind === "function" ? owner.decl.returns : types.void;
  add({
    key: "control:return",
    label: returns.kind === "void" ? "return" : "return ()",
    detail: returns.kind === "void" ? "statement" : describeType(returns),
    keywords: ["stop this script", "stop", "exit", "give back"],
    doc:
      owner.kind === "function"
        ? returns.kind === "void"
          ? `Finish \`${owner.decl.name}\` here.`
          : `Finish \`${owner.decl.name}\` and give back a value.`
        : blockDoc("sp_return"),
    category: "control",
    tier: 2,
    block:
      returns.kind === "void"
        ? { type: "sp_return", extraState: { hasValue: false } }
        : {
            type: "sp_return",
            extraState: { hasValue: true },
            inputs: { VALUE: slotFor(returns) },
          },
  });

  add({
    key: "comment",
    label: "// comment",
    detail: "note",
    keywords: ["comment", "note", "description", "//", "describe", "doc"],
    doc: blockDoc("sp_comment"),
    category: "comment",
    tier: 2,
    block: { type: "sp_comment", fields: { TEXT: "Note" } },
  });

  for (const c of extensionBlocks(["statement", "c-block"])) add(c);

  for (const [name, builtin] of Object.entries(builtins)) {
    if (name.startsWith("storage") && !program.stores?.length) continue;
    if (!returnTypes(name).some((t) => t.kind === "void")) continue;
    add({
      key: `builtin:${name}`,
      label: BUILTIN_LABELS[name]
        ? appWords(BUILTIN_LABELS[name], scene.app)
        : `${name}(${builtin.params.join(", ")})`,
      ...(BUILTIN_LABELS[name] ? { slots: builtin.params } : wordForm(name, builtin.params)),
      doc: builtin.doc,
      ...(BUILTIN_ALIASES[name] && { keywords: BUILTIN_ALIASES[name] }),
      category: callCategory(name),
      tier: 2,
      block: callBlock(name, builtin.params.length, true, [], slotsFor(name, scene)),
    });
  }
  return out;
}

function createVariable(program: Program): Completion {
  return {
    key: "top:variable",
    label: "Create variable",
    detail: "variable, shared",
    keywords: ["make a variable", "new variable", "global"],
    doc: blockDoc("create_variable"),
    category: "variable",
    tier: 2,
    action: "variable",
    block: {
      type: "sp_global",
      fields: { NAME: freshVariableName(program) },
      extraState: { type: types.number },
      inputs: { VALUE: num() },
    },
  };
}

function topLevel(program: Program, scene: SceneInfo): Completion[] {
  const signals: Completion[] = Object.entries(scene.nodes).flatMap(([nodeName, node]) =>
    Object.entries(node.signals).map(([signal, params]) => ({
      key: `signal:${nodeName}.${signal}`,
      label: `when ${nodeName} ${signal}`,
      detail: params.length
        ? `event, with ${params.map((p) => `${p.name}: ${describeType(p.type)}`).join(", ")}`
        : "event handler",
      doc: blockDoc("sp_when_signal"),
      category: "event" as const,
      tier: 1 as const,
      pickOf: `signal:${signal}`,
      block: {
        type: "sp_when_signal",
        fields: {
          NODE: nodeName,
          SIGNAL: signal,
          ...(node.signalFilters?.[signal] && { FILTER: node.signalFilters[signal][0] ?? ANY }),
        },
        extraState: { params, ...(node.signalFilters?.[signal] && { filter: true }) },
      },
    })),
  );
  return [
    {
      key: "top:script",
      label: "when Run clicked",
      detail: "event handler",
      doc: blockDoc("sp_when_started"),
      keywords: ["when flag clicked", "green flag", "start"],
      category: "event",
      tier: 2,
      block: { type: "sp_when_started" },
    },
    {
      key: "top:frame",
      label: "every frame",
      detail: "event handler",
      doc: blockDoc("sp_when_frame"),
      keywords: ["update", "each frame", "tick", "game loop", "process", "delta"],
      category: "event",
      tier: 2,
      block: { type: "sp_when_frame" },
      ...(!scene.game && { searchOnly: true }),
    },
    {
      key: "top:key",
      label: "when key pressed",
      detail: "event handler",
      doc: blockDoc("sp_when_key"),
      keywords: [
        "keyboard",
        "hotkey",
        "shortcut",
        "keypress",
        "when space key pressed",
        "key up",
        "key released",
        "let go",
      ],
      category: "event",
      tier: 2,
      block: { type: "sp_when_key", fields: { KEY: "Space" } },
    },
    ...signals,
    ...copyEvents(scene),
    {
      key: "top:subsceneStarted",
      label: appWords("when subscene starts", scene.app),
      detail: "event handler",
      doc: blockDoc("sp_when_subscene_starts", scene.app),
      keywords: [
        "subscenes.started",
        "when level starts",
        "level start",
        "level loaded",
        "spawn point",
        "state entered",
      ],
      category: "event",
      tier: 2,
      block: { type: "sp_when_subscene_starts" },
      ...(!scene.game && { searchOnly: true }),
    },
    ...(scene.self
      ? [
          {
            key: "top:cloned",
            label: "when I start as a clone",
            detail: "event handler",
            doc: blockDoc("sp_when_cloned"),
            keywords: ["clone", "copy"],
            category: "control" as const,
            tier: 2 as const,
            block: { type: "sp_when_cloned" },
            ...(!scene.game && { searchOnly: true }),
          },
        ]
      : []),
    ...extensionBlocks(["hat"]),
    {
      key: "top:function",
      label: "define doSomething",
      detail: "function",
      keywords: ["define", "make a function", "new function", "my block", "procedure"],
      doc: blockDoc("sp_function"),
      category: "function",
      tier: 2,
      action: "function",
      block: { type: "sp_function", fields: { NAME: "doSomething" } },
    },
    {
      key: "top:let",
      label: "let () = ()",
      detail: "variable, shared",
      keywords: ["variable", "global", "var", "const"],
      doc: blockDoc("sp_global"),
      category: "variable",
      tier: 2,
      block: { type: "sp_global", fields: { NAME: "name" }, inputs: { VALUE: hole() } },
      searchOnly: true,
    },
    createVariable(program),
    {
      key: "top:storage",
      label: "Create storage…",
      detail: "saved data",
      keywords: ["make storage", "save data", "database", "kv", "persist", "localStorage"],
      doc: blockDoc("create_storage"),
      category: "variable",
      tier: 2,
      action: "storage",
    },
    {
      key: "top:record",
      label: "Create record type…",
      detail: "record type",
      keywords: ["make a record type", "new record type", "struct", "interface", "object"],
      doc: blockDoc("create_record"),
      category: "list",
      tier: 2,
      action: "record",
    },
  ];
}

export const GROUPS: { name: string; subgroups: string[] }[] = [
  { name: "Events", subgroups: ["Run", "Signals", "Keys", "Screen", "Subscenes"] },
  {
    name: "Control",
    subgroups: ["Conditions", "Loops", "Time", "Go to", "Subscenes", "Prefabs", "Clones", "Stop"],
  },
  { name: "Nodes", subgroups: ["Properties", "Actions", "Tweens"] },
  ...Object.keys(MODIFIERS).map((name) => ({ name, subgroups: ["Properties"] })),
  { name: "Sound", subgroups: ["Play", "Stop", "Volume"] },
  { name: "Operators", subgroups: ["Math", "Compare", "Logic", "Text", "Casting"] },
  { name: "Variables", subgroups: ["Make", "Read", "Change"] },
  { name: "Lists", subgroups: ["Make", "Read", "Change"] },
  { name: "Records", subgroups: ["Make", "Fields"] },
  { name: "Storage", subgroups: ["Make", "Read", "Change"] },
  { name: "Values", subgroups: ["Typed in"] },
  { name: "URL", subgroups: ["Read", "Change"] },
  { name: "Functions", subgroups: ["Make", "Use"] },
  { name: "Classes", subgroups: ["Make", "Use"] },
  { name: "Output", subgroups: ["Console"] },
  { name: "Comments", subgroups: ["Notes"] },
];

/** Whether a category is Sprocket's, not one an extension adds. */
export const isBuiltInGroup = (name: string) => GROUPS.some((group) => group.name === name);

const BUILTIN_LABELS: Record<string, string> = {
  mathMin: "min of () and ()",
  mathMax: "max of () and ()",
  toText: "() as text",
  toNumber: "() as number",
  toBoolean: "() as boolean",
  keyDown: "key () pressed?",
  keyPressTime: "time key () was pressed",
  screenWidth: "screen width",
  screenHeight: "screen height",
  hideCursor: "hide mouse cursor",
  showCursor: "show mouse cursor",
  setCursor: "set mouse cursor to ()",
  setCursorImage: "set mouse cursor to image ()",
  copyText: "copy () to the clipboard",
  confirm: "confirm () and wait",
  ask: "ask () and wait",
  linkValue: "URL parameter ()",
  hasUrlParam: "URL has parameter ()?",
  urlParamNames: "URL parameter names",
  setUrlParam: "set URL parameter () to ()",
  deleteUrlParam: "delete URL parameter ()",
  projectLink: "project URL",
  linkWith: "project URL with () set to ()",
  nextFrame: "wait for the next frame",
  clock: "seconds since 1970",
  splitText: "split () at ()",
  upperCase: "() in capital letters",
  lowerCase: "() in small letters",
  trimText: "trim ()",
  sliceText: "letters of () from () up to ()",
  sceneName: "scene name",
  subsceneNumber: "subscene number",
  subsceneCount: "subscene count",
  subsceneName: "subscene name",
  pauseGame: "pause game",
  resumeGame: "resume game",
  gamePaused: "game paused?",
  hitStop: "freeze game for () seconds",
  soundTime: "seconds played of sound ()",
  stopAllSounds: "stop all sounds",
  setVolume: "set () volume to ()",
  changeVolume: "change () volume by ()",
  volumeOf: "() volume",
  muteBus: "mute ()",
  unmuteBus: "unmute ()",
  busMuted: "() muted?",
  widthOf: "width of ()",
  heightOf: "height of ()",
};

const BUILTIN_ALIASES: Record<string, string[]> = {
  mathMin: ["Math.min()", "minimum", "smaller of", "smallest", "at most", "clamp"],
  mathMax: ["Math.max()", "maximum", "larger of", "largest", "at least", "clamp"],
  toText: ["toText", "toString", "to string", "to text", "as string", "String", "str"],
  toNumber: [
    "toNumber",
    "to number",
    "as number",
    "Number",
    "parseFloat",
    "parseInt",
    "to int",
    "int",
  ],
  toBoolean: ["toBoolean", "to boolean", "Boolean", "bool", "true or false", "yes or no"],
  keyDown: ["keyDown", "isKeyDown", "key pressed", "key held", "is key down", "sensing"],
  keyPressTime: [
    "keyPressTime()",
    "key time",
    "timestamp",
    "timing",
    "rhythm",
    "beat",
    "when pressed",
  ],
  screenWidth: ["screenWidth", "screen width", "width", "game size", "resolution", "sensing"],
  screenHeight: ["screenHeight", "screen height", "height", "game size", "resolution", "sensing"],
  sceneName: [
    "sceneName",
    "scene name",
    "page name",
    "current scene",
    "current page",
    "level",
    "backdrop name",
  ],
  subsceneNumber: ["subscenes.number", "level number", "current level", "which level"],
  subsceneCount: ["subscenes.count", "level count", "how many levels", "number of levels"],
  subsceneName: ["subscenes.name", "level name", "current subscene", "state name"],
  hideCursor: ["game.cursorHidden = true", "mouse pointer", "hide mouse", "keyboard", "cursor"],
  showCursor: ["game.cursorHidden = false", "mouse pointer", "show mouse", "cursor"],
  setCursor: ["game.cursor = ", "mouse pointer", "cursor", "pointer", "crosshair", "hand"],
  setCursorImage: [
    "game.cursorImage = ",
    "mouse pointer",
    "cursor",
    "custom cursor",
    "sprite",
    "image",
  ],
  copyText: ["copyText", "clipboard", "copy text", "share", "paste"],
  confirm: ["confirm()", "ask yes or no", "are you sure", "question", "dialog", "popup", "answer"],
  ask: ["ask()", "prompt", "question", "type text", "input", "dialog", "popup", "answer"],
  linkValue: ["urlParams.get", "linkValue", "query", "search params", "address", "link", "invite"],
  hasUrlParam: ["urlParams.has", "query", "search params", "address", "link"],
  urlParamNames: ["urlParams.keys", "query", "search params", "address", "link", "all parameters"],
  setUrlParam: ["urlParams.set", "query", "search params", "address", "link", "change URL"],
  deleteUrlParam: ["urlParams.delete", "query", "search params", "address", "link", "remove"],
  projectLink: ["projectLink", "project link", "address", "share", "location", "invite"],
  linkWith: ["linkWith", "project link", "address", "share", "query", "search params", "invite"],
  nextFrame: ["nextFrame", "await nextFrame()", "one frame", "pause"],
  clock: ["Date.now", "time", "timer", "timestamp", "now", "stopwatch", "seconds since"],
  indexOf: ["indexOf", "item number of", "position", "find", "index of"],
  joinItems: ["join", "list as text", "combine", "separator"],
  splitText: ["split", "separate", "list of words", "letters"],
  upperCase: ["toUpperCase", "uppercase", "upper case", "caps"],
  lowerCase: ["toLowerCase", "lowercase", "lower case"],
  trimText: ["trim()", "strip", "remove spaces", "without spaces around it"],
  sliceText: ["from up to", "slice", "substring", "letters of", "part of text", "letter"],
  replaceText: ["replaceAll", "replace", "swap text"],
  pauseGame: ["game.paused = true", "pause", "freeze", "pause menu"],
  resumeGame: ["game.paused = false", "unpause", "resume", "continue"],
  gamePaused: ["game.paused", "is paused", "paused?"],
  hitStop: [
    "hit stop for seconds",
    "hitStop()",
    "freeze frame",
    "hit pause",
    "impact",
    "game feel",
    "juice",
  ],
  soundTime: [
    "seconds into",
    "soundTime()",
    "song position",
    "music time",
    "audio clock",
    "beat",
    "rhythm",
  ],
  stopAllSounds: ["stopAllSounds()", "stop sound", "silence", "mute", "stop music"],
  setVolume: ["setVolume()", "volume", "mixer", "bus", "music volume", "master volume"],
  changeVolume: ["changeVolume()", "volume", "mixer", "bus", "louder", "quieter", "fade"],
  volumeOf: ["volumeOf()", "volume", "mixer", "bus", "how loud"],
  muteBus: ["muteBus()", "mute", "mixer", "bus", "silence", "music off"],
  unmuteBus: ["unmuteBus()", "unmute", "mixer", "bus", "music on"],
  busMuted: ["busMuted()", "muted", "is muted", "mixer", "bus"],
  widthOf: ["widthOf()", "size", "bounds", "how wide", "level width", "world width"],
  heightOf: ["heightOf()", "size", "bounds", "how tall", "level height"],
  print: ["print()", "say", "log", "console.log", "output"],
};

const BUILTIN_GROUPS: Record<string, [string, string]> = {
  print: ["Output", "Console"],
  wait: ["Control", "Time"],
  keyDown: ["Events", "Keys"],
  keyPressTime: ["Events", "Keys"],
  screenWidth: ["Events", "Screen"],
  screenHeight: ["Events", "Screen"],
  hideCursor: ["Events", "Screen"],
  showCursor: ["Events", "Screen"],
  setCursor: ["Events", "Screen"],
  setCursorImage: ["Events", "Screen"],
  copyText: ["Events", "Screen"],
  confirm: ["Events", "Screen"],
  ask: ["Events", "Screen"],
  linkValue: ["URL", "Read"],
  hasUrlParam: ["URL", "Read"],
  urlParamNames: ["URL", "Read"],
  projectLink: ["URL", "Read"],
  linkWith: ["URL", "Read"],
  setUrlParam: ["URL", "Change"],
  deleteUrlParam: ["URL", "Change"],
  nextFrame: ["Control", "Time"],
  clock: ["Control", "Time"],
  indexOf: ["Lists", "Read"],
  joinItems: ["Lists", "Read"],
  splitText: ["Operators", "Text"],
  upperCase: ["Operators", "Text"],
  lowerCase: ["Operators", "Text"],
  trimText: ["Operators", "Text"],
  sliceText: ["Operators", "Text"],
  replaceText: ["Operators", "Text"],
  sceneName: ["Control", "Go to"],
  subsceneNumber: ["Control", "Subscenes"],
  subsceneCount: ["Control", "Subscenes"],
  subsceneName: ["Control", "Subscenes"],
  pauseGame: ["Control", "Time"],
  resumeGame: ["Control", "Time"],
  gamePaused: ["Control", "Time"],
  hitStop: ["Control", "Time"],
  soundTime: ["Sound", "Play"],
  stopAllSounds: ["Sound", "Stop"],
  setVolume: ["Sound", "Volume"],
  changeVolume: ["Sound", "Volume"],
  volumeOf: ["Sound", "Volume"],
  muteBus: ["Sound", "Volume"],
  unmuteBus: ["Sound", "Volume"],
  busMuted: ["Sound", "Volume"],
  widthOf: ["Nodes", "Properties"],
  heightOf: ["Nodes", "Properties"],
  toText: ["Operators", "Casting"],
  toNumber: ["Operators", "Casting"],
  toBoolean: ["Operators", "Casting"],
  round: ["Operators", "Math"],
  floor: ["Operators", "Math"],
  mathAbs: ["Operators", "Math"],
  mathMin: ["Operators", "Math"],
  mathMax: ["Operators", "Math"],
  mathSqrt: ["Operators", "Math"],
  mathSin: ["Operators", "Math"],
  mathCos: ["Operators", "Math"],
  random: ["Operators", "Math"],
  length: ["Lists", "Read"],
  contains: ["Lists", "Read"],
  push: ["Lists", "Change"],
  removeAt: ["Lists", "Change"],
  storageGet: ["Storage", "Read"],
  storageHas: ["Storage", "Read"],
  storageKeys: ["Storage", "Read"],
  storagePut: ["Storage", "Change"],
  storageDelete: ["Storage", "Change"],
};

function groupOf(c: Completion): [string, string] {
  if (c.group && c.subgroup) return [c.group, c.subgroup];
  const colon = c.key.indexOf(":");
  const [kind, rest] = colon < 0 ? [c.key, ""] : [c.key.slice(0, colon), c.key.slice(colon + 1)];
  switch (kind) {
    case "top":
      if (rest === "script") return ["Events", "Run"];
      if (rest === "cloned") return ["Control", "Clones"];
      if (rest === "frame") return ["Events", "Run"];
      if (rest === "key") return ["Events", "Keys"];
      if (rest.startsWith("subscene")) return ["Events", "Subscenes"];
      if (rest === "function") return ["Functions", "Make"];
      if (rest === "variable") return ["Variables", "Make"];
      if (rest === "storage") return ["Storage", "Make"];
      return ["Records", "Make"];
    case "signal":
      return ["Events", "Signals"];
    case "class":
      return ["Classes", rest.startsWith("make") ? "Make" : "Use"];
    case "ext": {
      const extension = findExtension(rest.slice(0, rest.lastIndexOf(":")));
      if (extension?.core) return ["Control", "Timing"];
      const opcode = rest.slice(rest.lastIndexOf(":") + 1);
      const block = extension?.blocks.find((b) => b.opcode === opcode);
      return [extension?.name ?? "Extensions", block?.group ?? "Blocks"];
    }
    case "prop":
    case "setProp":
      return ["Nodes", "Properties"];
    case "nodeCall":
      return ["Nodes", "Actions"];
    case "tween":
      return ["Nodes", "Tweens"];
    case "changeScene":
      return ["Control", "Go to"];
    case "subscene":
      return ["Control", "Subscenes"];
    case "sound":
      return ["Sound", "Play"];
    case "spawn":
    case "isA":
      return ["Control", "Prefabs"];
    case "comment":
      return ["Comments", "Notes"];
    case "control":
      if (rest.startsWith("if")) return ["Control", "Conditions"];
      if (rest.startsWith("return")) return ["Control", "Stop"];
      if (rest === "clone" || rest === "deleteClone") return ["Control", "Clones"];
      return ["Control", "Loops"];
    case "var":
      return ["Variables", "Read"];
    case "set":
    case "let":
      return ["Variables", "Change"];
    case "field":
    case "setField":
      return ["Records", "Fields"];
    case "record":
      return ["Records", "Make"];
    case "index":
    case "length":
      return ["Lists", "Read"];
    case "push":
    case "setIndex":
      return ["Lists", "Change"];
    case "list":
      return ["Lists", "Make"];
    case "fn":
      return ["Functions", "Use"];
    case "lit":
      return rest === "true" || rest === "false" ? ["Operators", "Logic"] : ["Values", "Typed in"];
    case "op":
      if (rest.startsWith("join")) return ["Operators", "Text"];
      if (/and|or|not/.test(rest)) return ["Operators", "Logic"];
      if (/[=≠<>≤≥]/.test(rest)) return ["Operators", "Compare"];
      return ["Operators", "Math"];
    case "builtin":
      return BUILTIN_GROUPS[rest] ?? ["Functions", "Use"];
    default:
      return ["Functions", "Use"];
  }
}

const groupRank = (group: string, subgroup: string) => {
  const found = GROUPS.findIndex((x) => x.name === group);
  // Extensions come after everything built in, as in Scratch.
  const g = found < 0 ? GROUPS.length : found;
  const known = GROUPS[g]?.subgroups ?? [];
  const s = known.indexOf(subgroup);
  return g * 100 + (s < 0 ? known.length : s);
};

/** Where a block's group comes among its extension's, in the order the extension lists them. */
function extensionRank(c: Completion): number {
  if (!c.key.startsWith("ext:")) return 0;
  const at = c.key.lastIndexOf(":");
  const blocks = findExtension(c.key.slice(4, at))?.blocks ?? [];
  const group = blocks.find((b) => b.opcode === c.key.slice(at + 1))?.group;
  return blocks.findIndex((b) => b.group === group);
}

function grouped(items: Completion[]): Completion[] {
  const extensionOrder = [...new Set(items.map((c) => groupOf(c)[0]))];
  return items
    .map((c, order) => {
      const [group, subgroup] = groupOf(c);
      const rank = groupRank(group, subgroup);
      const within = c.key.startsWith("ext:") ? extensionOrder.indexOf(group) : 0;
      return { c: { ...c, group, subgroup }, order, rank, within, sub: extensionRank(c) };
    })
    .sort((a, b) => a.rank - b.rank || a.within - b.within || a.sub - b.sub || a.order - b.order)
    .map((x) => x.c);
}

// By node type; "*" is any type with the method.
const METHOD_BLOCKS: Record<
  string,
  { type: DescribedBlock; label: (node: string) => string; inputs: Record<string, ConnectionState> }
> = {
  shake: {
    type: "sp_shake",
    label: (node) => `shake ${node} by () for () seconds`,
    inputs: { STRENGTH: num(8), SECONDS: num(0.3) },
  },
};

const METHOD_ALIASES: Record<string, Record<string, string[]>> = {
  "*": {
    grabFocus: ["grab_focus", "focus", "select button", "keyboard", "menu"],
    clear: ["empty", "remove all", "delete copies", "spawn"],
    shake: ["camera shake", "screen shake", "rumble", "explosion", "game feel", "juice"],
  },
};

/** True when a lesson's block list lets this entry show: a category, a whole key, or a key's start before `:` or `.`. */
export function blockAllowed(c: Completion, allowed: readonly string[]) {
  if (c.category === "literal" || c.key === "comment") return true;
  return allowed.some(
    (a) =>
      a === c.category || a === c.key || c.key.startsWith(`${a}:`) || c.key.startsWith(`${a}.`),
  );
}

/** Bitwise operators are for the Advanced workspace. Typing one as code still works in Basic. */
export const withoutBitwise = (set: CompletionSet): CompletionSet => ({
  ...set,
  items: set.items.filter((c) => !c.keywords?.includes("bitwise")),
});

/** Only the blocks a lesson allows. Typing code to compose blocks is off, so it can't reach the rest. */
export function narrowTo(
  set: CompletionSet,
  allowed: readonly string[] | undefined,
): CompletionSet {
  if (!allowed) return set;
  const { composes: _, ...rest } = set;
  return { ...rest, items: set.items.filter((c) => blockAllowed(c, allowed)) };
}

/** What the menu lists before anything is typed: each block once (ADR 0010). */
export function browsable(set: CompletionSet): Completion[] {
  const seen = new Set<string>();
  return listable(set).filter((c) => {
    if (!c.pickOf) return true;
    if (seen.has(c.pickOf)) return false;
    seen.add(c.pickOf);
    return true;
  });
}

/** Everything that fits here and isn't search-only, every pick included. */
export function listable(set: CompletionSet): Completion[] {
  return set.items.filter((c) => c.tier < 3 && !c.searchOnly);
}

export function rank(set: CompletionSet, query: string, recency: Recency): Completion[] {
  const q = query.trim();
  const recent = (key: string) => recency.lastIndexOf(key);
  const tierOf = (c: Completion) => (c.tier === 2 && recent(c.key) >= 0 ? 1.5 : c.tier);

  let scored = scoring(q ? set.items : browsable(set), q);
  if (!scored.length) scored = scoring(unfitting(set, q), q);
  // Code typed whole goes first, unless a block's own words match: then "set position" is the
  // set position block, not `set "position" volume to ()` or `let position; …`.
  const fits = scored.filter((s) => s.item.tier !== 3);
  const composites = composed(set, q);
  const whole = composites.some((c) => c.whole);
  // The words of `name || ""` are only `name`, but nobody means just that.
  const logic = whole && /\|\||&&/.test(q);
  const direct = !logic && fits.some((s) => s.quality <= WORDS_MATCH);
  // In code or a quote, letters found in the middle of a block's words are a coincidence.
  if ((whole && CODE.test(q)) || quotedText(q) !== undefined)
    scored = scored.filter((s) => s.quality <= WORDS_MATCH);
  // `Store.userName` typed alone is the block that's listed, not a new one.
  const listed = MEMBER.test(q) && scored.some((s) => s.quality <= 0);
  const typed = new Set(words(q.toLowerCase()));
  // Finishing a block's words for you (`set "position" volume to ()`) or adding a `let` is a
  // guess, after even a typo's match.
  const guessed = ({ item, adds }: Composed) =>
    adds || words(item.label.toLowerCase()).some((w) => !typed.has(w));
  const labels = new Set(scored.map((s) => s.item.label.toLowerCase()));
  const made = (listed ? [] : composites)
    // Typed whole, a block that's already listed is only a copy of it.
    .filter(({ item }) => !labels.has(item.label.toLowerCase()))
    .map((c, i) => ({
      item: c.item,
      order: i - set.items.length,
      quality: guessed(c) ? (fits.length ? TYPO + 0.5 : -Infinity) : direct ? COMPOSED : -Infinity,
    }));
  const ranked = [...made, ...scored]
    .sort(
      (a, b) =>
        // Doesn't fit here: after everything that does, however well it matches.
        Number(a.item.tier === 3) - Number(b.item.tier === 3) ||
        a.quality - b.quality ||
        tierOf(a.item) - tierOf(b.item) ||
        recent(b.item.key) - recent(a.item.key) ||
        (q ? simplicity(a.item) - simplicity(b.item) : 0) ||
        a.order - b.order,
    )
    .map((s) => s.item);

  return [
    ...typedLiterals(set, q, whole),
    ...typedKeys(set, q),
    ...typedFunction(set, q),
    ...comparisons(set, q),
    ...ranked,
    ...notMadeYet(set, q),
  ];
}

interface Scored {
  item: Completion;
  order: number;
  quality: number;
}

// The menu asks for the same matches twice: to list them, and to finish the word being typed.
const lastScored = new WeakMap<Completion[], { q: string; scored: Scored[] }>();

function scoring(items: Completion[], q: string): Scored[] {
  const last = lastScored.get(items);
  if (last?.q === q) return last.scored;
  const scored: Scored[] = [];
  items.forEach((item, order) => {
    const quality = matchEntry(item, q);
    if (quality !== null) scored.push({ item, order, quality });
  });
  lastScored.set(items, { q, scored });
  return scored;
}

const CODE = /["“”‘`=<>+*/%(){}[\]]|'|\w’$/;

// Words the language keeps for itself, with the block for the ones that have one.
const KEYWORDS: Record<string, BlockState | null> = {
  return: { type: "sp_return", extraState: { hasValue: false } },
  break: { type: "sp_break" },
  continue: { type: "sp_continue" },
  this: { type: "sp_this" },
  ...Object.fromEntries(
    ["true", "false", "let", "const", "var", "if", "else", "for", "while", "new", "null"]
      .concat("class", "function", "super", "and", "or", "not")
      .map((word) => [word, null]),
  ),
};

/** The name typed, as a block to drag to where it belongs, before the variable is made. */
function notMadeYet(set: CompletionSet, q: string): Completion[] {
  if (!set.composes || !/^[A-Za-z_$][\w$]*$/.test(q)) return [];
  const { fits, scope } = set.composes;
  const item = (
    key: string,
    value: boolean,
    c: Pick<Completion, "doc" | "detail" | "category" | "block">,
  ): Completion[] => {
    const loose = fits === (value ? "statement" : "value");
    return [{ key, label: q, tier: 2, ...c, ...(loose && { loose }) }];
  };
  if (Object.hasOwn(KEYWORDS, q)) {
    const block = KEYWORDS[q];
    if (!block || set.items.some((c) => c.block?.type === block.type)) return [];
    return item(`keyword:${q}`, q === "this", {
      detail: "keyword",
      doc: "It doesn't work here. Drag it to where it does.",
      category: q === "this" ? "variable" : "control",
      block,
    });
  }
  if (scope.includes(q)) return [];
  return item(`name:${q}`, true, {
    detail: "name",
    doc: `A block for \`${q}\`. It works where there's a variable with that name.`,
    category: "variable",
    block: varBlock(q),
  });
}

// `Store.lives` where text goes: the member still comes up, when nothing that fits matches.
function unfitting(set: CompletionSet, q: string): Completion[] {
  if (set.composes?.fits !== "value" || !MEMBER.test(q)) return [];
  return set.composes.values.map((c) => ({ ...c, tier: 3 }));
}

// Fewer holes and words first, when two blocks match as well.
const simplicity = (c: Completion) =>
  c.key.startsWith("compose:")
    ? 0
    : (c.label.match(/\(\)|<>/g)?.length ?? 0) * 8 + c.label.replace(/\(\)|<>/g, "").length;

// "key a pressed", "when space key pressed", "a held": those blocks with that key picked.
function typedKeys(set: CompletionSet, q: string): Completion[] {
  if (!/\b(key|pressed|held|down)\b/i.test(q)) return [];
  const rest = q
    .replace(/[?]/g, " ")
    .replace(/\b(when|is|key|pressed|held|down)\b/gi, " ")
    .trim();
  if (!rest) return [];
  const key = keyOptions().find((o) => matchKey(o.value, rest) === 0);
  if (!key) return [];
  const name = key.value === "Space" ? "space" : key.label;
  const out: Completion[] = [];
  const event = set.items.find((c) => c.key === "top:key");
  if (event)
    out.push({
      ...event,
      key: `top:key:${key.value}`,
      label: `when ${name} key pressed`,
      block: { type: "sp_when_key", fields: { KEY: key.value } },
    });
  const held = set.items.find((c) => c.key === "builtin:keyDown");
  if (held)
    out.push({
      ...held,
      key: `builtin:keyDown:${key.value}`,
      label: `key ${name} pressed?`,
      block: callBlock("keyDown", 1, false, [], [keyMenu(key.value)]),
    });
  return /^when\b/i.test(q) ? out : out.reverse();
}

// `def jump`: a definition with that name.
function typedFunction(set: CompletionSet, q: string): Completion[] {
  const name = /^(?:define|def|function|func|fn)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:\(\s*\)?)?$/i.exec(
    q,
  )?.[1];
  const define = name && set.items.find((c) => c.key === "top:function");
  if (!define || define.label === `define ${name}`) return [];
  const { action: _, ...item } = define;
  return [
    {
      ...item,
      key: `top:function:${name}`,
      label: `define ${name}`,
      block: { type: "sp_function", fields: { NAME: name } },
    },
  ];
}

/** A value typed where only true or false goes: `5` starts `5 = ()`, `5 < ()`, and `5 > ()`. */
function comparisons(set: CompletionSet, q: string): Completion[] {
  if (!set.composes?.boolean || !q) return [];
  const known = set.composes.values.some(
    (c) =>
      c.detail !== "boolean" &&
      (c.label === q || c.keywords?.includes(q)) &&
      /^(var|prop|field):/.test(c.key),
  );
  if (!known && !Number.isFinite(Number(q)) && !/^(["'“‘]).*["'”’]$/.test(q)) return [];
  return ["==", "<", ">"].flatMap((op) =>
    composed(set, `${q} ${op}`)
      .slice(0, 1)
      .map(({ item }) => ({
        ...item,
        key: `compose:${op}`,
        label: `${q} ${op === "==" ? "=" : op} ()`,
        detail: "boolean",
      })),
  );
}

interface Composed {
  item: Completion;
  /** Adds a `let` that wasn't typed. */
  adds: boolean;
  /** Everything it needs was typed. */
  whole: boolean;
}

function composed(set: CompletionSet, q: string): Composed[] {
  if (!set.composes || !q) return [];
  const { scene, fits, scope, classes, values, resolves, inputs } = set.composes;
  const found = compose(q, {
    scene,
    classes: new Set(classes),
    fits,
    scope: new Set(scope),
    entries: set.items,
    values,
  });
  const kept = found.filter((c) => resolves(c.block));
  const made = kept.map((c, i): Completion => ({
    key: `compose:${i}`,
    label: c.label,
    detail: c.newVariable !== undefined ? "composite, new variable" : "composite",
    doc:
      c.newVariable !== undefined
        ? `Makes a new variable, \`${c.newVariable}\`.`
        : "Adds the blocks for this code.",
    category: c.category,
    tier: 0,
    block: c.block,
  }));
  return inputColored(made, inputs).map((item, i) => ({
    item,
    adds: !!kept[i]!.adds,
    whole: kept[i]!.filled === 0,
  }));
}

/** What's in a quote that is all of the query, with either of its ends still missing. */
function quotedText(q: string): string | undefined {
  if (/^["“'‘]/.test(q)) return q.slice(1).replace(/["”'’]$/, "");
  return /^[^"“”]*[^"“”\s]["”]$|^[^'"‘’“”]*[^'"‘’“”\s]['’]$/.test(q) ? q.slice(0, -1) : undefined;
}

function typedLiterals(set: CompletionSet, q: string, whole: boolean): Completion[] {
  const out: Completion[] = [];
  const number = set.items.find((c) => c.key === "lit:number");
  if (number && q !== "" && Number.isFinite(Number(q))) {
    out.push({
      ...number,
      key: "lit:number",
      label: q,
      block: { type: "sp_number", fields: { NUM: Number(q) } },
    });
  }
  const comment = set.items.find((c) => c.key === "comment");
  if (comment && q.startsWith("//")) {
    const value = q.slice(2).trim();
    out.push({
      ...comment,
      label: `// ${value}`,
      block: { type: "sp_comment", fields: { TEXT: value || "Note" } },
    });
  }
  const text = set.items.find((c) => c.key === "lit:text");
  const value = quotedText(q);
  // `print abc"` is the print block, unless there's no such block.
  if (text && value !== undefined && (/^["“'‘]/.test(q) || !whole)) {
    out.push({
      ...text,
      key: "lit:text",
      label: `“${value}”`,
      block: { type: "sp_text", fields: { TEXT: value } },
    });
  }
  return out;
}

const SYNONYMS: [RegExp, string][] = [
  [/\bclicked\b/gi, "pressed"],
  [/\bclicks\b/gi, "presses"],
  [/\bclicking\b/gi, "pressing"],
  [/\bclick\b/gi, "press"],
];

function matchEntry(item: Completion, query: string): number | null {
  const direct = matchQuery(item, query);
  if (direct !== null) return direct;
  const alias = SYNONYMS.reduce((q, [from, to]) => q.replace(from, to), query);
  if (alias === query) return null;
  const quality = matchQuery(item, alias);
  // After every block that matches the words as typed ("clicked" finds "when Run clicked" first).
  return quality === null ? null : quality + ALIAS_PENALTY;
}

const ALIAS_PENALTY = 10;

function matchQuery(item: Completion, query: string): number | null {
  const label = score(item.label, query);
  if (label !== null) return label;
  const keyword = item.keywords
    ?.map((k) => score(k, query))
    .filter((m): m is number => m !== null)
    .sort((a, b) => a - b)[0];
  // An alias counts a little less than the same match on the block's own words, and one typed
  // whole still comes after a block whose words start that way.
  if (keyword === -1 && !MEMBER.test(query)) return 0.5;
  return keyword === undefined ? null : keyword + 1;
}

const words = (text: string) => text.split(/[^a-z0-9]+/).filter(Boolean);

/** Every key looks through the words of every block, so each text is only split once. */
function remembered<T>(make: (text: string) => T): (text: string) => T {
  const made = new Map<string, T>();
  return (text) => {
    let value = made.get(text);
    if (value === undefined) {
      if (made.size > 20_000) made.clear();
      made.set(text, (value = make(text)));
    }
    return value;
  };
}

const labelWords = remembered((label) => {
  const text = label
    .toLowerCase()
    .replace(/\(\)|<>|…/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { text, own: words(text), squashed: text.replace(/[^a-z0-9]/g, "") };
});

const queryWords = remembered((query) => {
  const q = query.toLowerCase().replace(/\s+/g, " ");
  return { q, member: MEMBER.test(q), typed: words(q), squashed: q.replace(/[^a-z0-9]/g, "") };
});

const LETTER = /[a-z0-9]/;

function startsWord(text: string, q: string) {
  for (let at = text.indexOf(q); at >= 0; at = text.indexOf(q, at + 1))
    if (at === 0 || !LETTER.test(text[at - 1]!)) return true;
  return false;
}

// Every query word starts a label word.
const WORDS_MATCH = 3;
// Where code typed whole goes when a block's words match too.
const COMPOSED = 5.5;
const TYPO = 6;

/**
 * How well `query` matches a label, lower is better, null for no match. Only the label's own
 * words count: its holes (`()`) are left out. A phrase beats scattered words, word starts beat
 * the middle of words, and typos come last.
 */
function score(label: string, query: string): number | null {
  if (!query) return 0;
  const { q, member, typed, squashed } = queryWords(query);
  if (member) return memberScore(label, q);
  if (q.includes(".")) return match(label, q);
  const { text, own, squashed: run } = labelWords(label);
  if (text === q) return -1;
  if (text.startsWith(q)) return 0;
  if (startsWord(text, q)) return 1;
  if (!typed.length) return text.includes(q) ? 4 : null;
  let at = 0;
  const inOrder = typed.every((word) => {
    while (at < own.length && !own[at]!.startsWith(word)) at++;
    return at++ < own.length;
  });
  if (inOrder) return 2;
  if (typed.every((word) => own.some((w) => w.startsWith(word)))) return WORDS_MATCH;
  if (text.includes(q)) return 4;
  if (typed.every((word) => text.includes(word))) return 5;
  // "setpos" for "set position".
  if (squashed.length >= 3 && run.startsWith(squashed)) return 5;
  if (typed.every((word) => own.some((w) => near(w, word)))) return TYPO;
  return null;
}

// `Store.user`: a name, a dot and the start of a member.
const MEMBER = /^[a-z_$][\w$]*\.[\w$.]*$/i;

function memberScore(label: string, query: string): number | null {
  const path = /^(?:set )?([\w$]+)\.([\w$.]+)/.exec(label);
  if (!path) return null;
  const [, owner, member] = path as unknown as [string, string, string];
  const dot = query.indexOf(".");
  const head = query.slice(0, dot).toLowerCase();
  const tail = query.slice(dot + 1).toLowerCase();
  const whole = owner.toLowerCase();
  if (!whole.startsWith(head)) return null;
  const extra = whole === head ? 0 : 0.5;
  const name = member.toLowerCase();
  if (name === tail) return extra - 1;
  if (name.startsWith(tail)) return extra;
  const parts = member.split(/\.|(?=[A-Z])/).map((part) => part.toLowerCase());
  if (parts.some((_, i) => parts.slice(i).join("").startsWith(tail))) return extra + 1;
  if (name.includes(tail)) return extra + 2;
  if (name[0] === tail[0] && subsequence(name, tail)) return extra + 3;
  return tail.length >= 4 && oneOff(name.slice(0, tail.length), tail) ? TYPO : null;
}

// A typo: the word's start with one letter wrong, missing, extra or swapped.
function near(word: string, typed: string) {
  if (typed.length < 3) return false;
  if (word.startsWith(typed[0]!) && subsequence(word, typed) && typed.length >= word.length - 1)
    return true;
  if (typed.length < 4) return false;
  return (
    oneOff(word.slice(0, typed.length + 1), typed) ||
    oneOff(word.slice(0, typed.length), typed) ||
    oneOff(word.slice(0, typed.length - 1), typed)
  );
}

function subsequence(word: string, typed: string) {
  let i = 0;
  for (const ch of word) if (ch === typed[i]) i++;
  return i === typed.length;
}

/** Whether they're the same but for one letter wrong, missing, extra, or swapped with the next. */
export function oneOff(a: string, b: string) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x: number, y: number) => a.slice(i + x) === b.slice(i + y);
  if (Math.abs(a.length - b.length) > 1) return false;
  return (
    rest(1, 1) || rest(1, 0) || rest(0, 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(2, 2))
  );
}

export function match(label: string, query: string): number | null {
  if (!query) return 0;
  const l = label.toLowerCase();
  const q = query.toLowerCase();
  if (q.includes(".")) {
    const dot = q.indexOf(".");
    const at = l.indexOf(".");
    if (at < 0) return null;
    const fits = l.slice(0, at).startsWith(q.slice(0, dot)) && l.startsWith(q.slice(dot), at);
    return fits ? 0 : null;
  }
  if (l.startsWith(q)) return 0;
  if (l.split(/[^a-z0-9]+/).some((word) => word.startsWith(q))) return 1;
  if (l.includes(q)) return 2;
  let i = 0;
  for (const ch of l) if (ch === q[i]) i++;
  return i === q.length ? 3 : null;
}

export interface MatchedText {
  text: string;
  // Where the query sits in `text`; -1 when its letters are spread out.
  start: number;
}

// The label or alias a query matched, for showing it in the search box.
export function matchedText(item: Completion, query: string): MatchedText | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  let best: { text: string; quality: number } | null = null;
  for (const [i, text] of [item.label, ...(item.keywords ?? [])].entries()) {
    const quality = match(text, q);
    if (quality === null) continue;
    const score = quality + (i === 0 ? 0 : 0.5);
    if (!best || score < best.quality) best = { text, quality: score };
  }
  if (!best) return null;
  const lower = best.text.toLowerCase();
  if (lower.startsWith(q)) return { text: best.text, start: 0 };
  const word = lower.search(new RegExp(`(?<=[^a-z0-9])${escapeRegExp(q)}`));
  if (word >= 0) return { text: best.text, start: word };
  const inside = lower.indexOf(q);
  return { text: best.text, start: inside };
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The query with its last word finished, so more code can be typed after it.
export function completeWord(set: CompletionSet, query: string, recency: Recency): string | null {
  const word = /[A-Za-z_$][\w$.]*$/.exec(query);
  if (!word || inQuotes(query)) return null;
  const head = query.slice(0, word.index);
  const typed = word[0].toLowerCase();
  for (const item of rank({ ...set, composes: undefined }, word[0], recency)) {
    const forms = [...(item.syntax ?? []), item.label].map((form) =>
      form.split(/\{|\(\)|<>|…/)[0]!.trim(),
    );
    for (const text of [...forms, ...(item.keywords ?? [])])
      if (text.length > typed.length && text.toLowerCase().startsWith(typed)) return head + text;
  }
  return null;
}

import {
  codeName,
  fromCopies,
  identifierOf,
  nameCollides,
  SELF,
  type Expr,
  type Program,
  type Stmt,
} from "@sprocket/lang";
import {
  allScripts,
  findScript,
  locateNode,
  updateScript,
  type Project,
  type SceneNode,
} from "./model.ts";
import { renameInTree } from "./propSearch.ts";
import { mapProgram, renameFunction, renameVariable } from "./refactor.ts";
import {
  hasOwnProp,
  localsOf,
  namesNear,
  nodesSeen,
  renameLocal,
  renameParam,
  scriptsRunOn,
  unitsOf,
} from "./scopeRename.ts";
import { followRenames } from "./scriptReplace.ts";

/** Something with a name that scripts use. */
export type SymbolTarget =
  | { kind: "node"; id: string }
  /** A script variable, or storage. */
  | { kind: "variable"; scriptId: string; id: string }
  | { kind: "function"; scriptId: string; id: string }
  /** A variable made inside a block, or a loop's. */
  | { kind: "local"; scriptId: string; id: string }
  /** A function's or method's input. */
  | { kind: "input"; scriptId: string; id: string; index: number };

export interface Reference {
  scriptId: string;
  /** The block, variable, or function with the name in it. */
  id: string;
  /** It's where the name is made. */
  declares: boolean;
}

const programOf = (project: Project, scriptId: string) =>
  findScript(project, scriptId)?.script.program;

const globalsOf = (program: Program) => [...program.globals, ...(program.stores ?? [])];

export function symbolName(project: Project, target: SymbolTarget): string | undefined {
  if (target.kind === "node") return locateNode(project, target.id)?.node.name;
  const program = programOf(project, target.scriptId);
  if (!program) return undefined;
  switch (target.kind) {
    case "variable":
      return globalsOf(program).find((g) => g.id === target.id)?.name;
    case "function":
      return program.functions.find((f) => f.id === target.id)?.name;
    case "local":
      return unitsOf(program)
        .flatMap(localsOf)
        .find((l) => l.id === target.id)?.name;
    case "input":
      return unitsOf(program).find((u) => u.id === target.id)?.params[target.index]?.name;
  }
}

function renameInProgram(
  program: Program,
  target: Exclude<SymbolTarget, { kind: "node" }>,
  to: string,
): Program {
  switch (target.kind) {
    case "variable": {
      const from = globalsOf(program).find((g) => g.id === target.id)?.name;
      return from === undefined ? program : renameVariable(program, from, to);
    }
    case "function":
      return renameFunction(program, target.id, to);
    case "local":
      return renameLocal(program, target.id, to);
    case "input":
      return renameParam(program, target.id, target.index, to);
  }
}

/** Gives something a new name, and every use of it. */
export function renameSymbol(project: Project, target: SymbolTarget, to: string): Project {
  const from = symbolName(project, target);
  if (from === undefined || from === to) return project;
  if (target.kind === "node") {
    const scene = locateNode(project, target.id)!.scene;
    return renameInTree(project, scene.id, target.id, to);
  }
  const next = updateScript(project, target.scriptId, (s) => ({
    ...s,
    program: renameInProgram(s.program, target, to),
  }));
  const isPublic =
    target.kind === "variable" &&
    programOf(project, target.scriptId)!.globals.some((g) => g.id === target.id && g.public);
  return isPublic ? followRenames(next, target.scriptId, [[from, to]]) : next;
}

/** The names a new one can't be: what else it would be mistaken for. */
export function namesBeside(project: Project, target: Exclude<SymbolTarget, { kind: "node" }>) {
  const program = programOf(project, target.scriptId);
  if (!program) return [];
  const from = symbolName(project, target);
  const units = unitsOf(program);
  const near =
    target.kind === "local"
      ? units.filter((u) => localsOf(u).some((l) => l.id === target.id))
      : target.kind === "input"
        ? units.filter((u) => u.id === target.id)
        : units;
  const inUnits = near.flatMap((u) => namesNear(program, u));
  const names = near.length ? inUnits : namesNear(program, { id: "", params: [], body: [] });
  return names.filter((n) => n !== from);
}

export const isTaken = (
  project: Project,
  target: Exclude<SymbolTarget, { kind: "node" }>,
  name: string,
) => nameCollides(namesBeside(project, target), name);

// No one can type it, so whatever has it after a rename is a use of what was renamed.
const MARK = "\u0000";

function marked(value: unknown, found: (id: string) => void, owner = "") {
  if (value === MARK) return found(owner);
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) return value.forEach((v) => marked(v, found, owner));
  const id = "id" in value && typeof value.id === "string" ? value.id : owner;
  for (const inner of Object.values(value)) marked(inner, found, id);
}

const usesIn = (program: Program) => {
  const ids = new Set<string>();
  marked(program, (id) => ids.add(id));
  return ids;
};

/** Every place in a script that a rename would change, which is every use. */
export function findReferences(project: Project, target: SymbolTarget): Reference[] {
  const before = new Map(allScripts(project).map(({ script }) => [script.id, script.program]));
  const own = target.kind === "node" ? undefined : target.scriptId;
  return allScripts(renameSymbol(project, target, MARK))
    .filter(({ script }) => before.get(script.id) !== script.program)
    .flatMap(({ script }) =>
      [...usesIn(script.program)].map((id) => ({
        scriptId: script.id,
        id,
        declares: script.id === own && id === target.id,
      })),
    )
    .sort((a, b) => Number(b.scriptId === own) - Number(a.scriptId === own));
}

/** A name in a script, and what it stands for. */
type Named = [name: string, target: SymbolTarget];

const BODIES = ["body", "thenBody", "elseBody", "catchBody"];

/** A statement's values, without the blocks inside it. */
function valuesOf(stmt: Stmt): Expr[] {
  const lone: Record<string, unknown> = { ...stmt };
  for (const key of BODIES) if (key in lone) lone[key] = [];
  const found: Expr[] = [];
  mapProgram(
    {
      records: [],
      globals: [],
      functions: [],
      scripts: [{ id: "", event: { kind: "started" }, body: [lone as Stmt] }],
    },
    { expr: (e) => (found.push(e), e) },
  );
  return found;
}

function variableAt(program: Program, scriptId: string, id: string, name: string) {
  for (const unit of unitsOf(program)) {
    if (!holds(unit, id)) continue;
    for (const local of localsOf(unit).filter((l) => l.name === name))
      if (local.id === id || usesIn(renameLocal(program, local.id, MARK)).has(id))
        return { kind: "local", scriptId, id: local.id } as const;
    const index = unit.params.findIndex((p) => p.name === name);
    if (index < 0) continue;
    // What an event hands over is named by the event.
    if (program.scripts.some((s) => s.id === unit.id)) return undefined;
    return { kind: "input", scriptId, id: unit.id, index } as const;
  }
  const global = globalsOf(program).find((g) => g.name === name);
  return global && ({ kind: "variable", scriptId, id: global.id } as const);
}

function holds(value: unknown, id: string): boolean {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some((v) => holds(v, id));
  return ("id" in value && value.id === id) || Object.values(value).some((v) => holds(v, id));
}

/**
 * What's named at a place in a script: a block, or a line of code (`word` is the name under the
 * caret there). Without a word, a node's variable comes before the node.
 */
export function symbolAt(
  project: Project,
  scriptId: string,
  id: string,
  word?: string,
): SymbolTarget | undefined {
  const ref = findScript(project, scriptId);
  if (!ref) return undefined;
  const { program } = ref.script;
  const scopes = nodesSeen(project, ref);
  const nodeNamed = (name: string): SceneNode | undefined =>
    scopes.map((seen) => seen.get(name)).find((n) => n && locateNode(project, n.id));
  const onNode = (nodeName: string, name?: string): Named[] => {
    const node = nodeNamed(nodeName);
    const holder = scopes.map((seen) => seen.get(nodeName)).find((n) => !!n);
    const found: Named[] = [];
    if (holder && name && !hasOwnProp(holder, name))
      for (const script of scriptsRunOn(project, holder)) {
        const global = script.program.globals.find((g) => g.name === name);
        if (!global) continue;
        found.push([name, { kind: "variable", scriptId: script.id, id: global.id }]);
        break;
      }
    if (node && nodeName !== SELF) found.push([node.name, { kind: "node", id: node.id }]);
    return found;
  };
  const variable = (at: string, name: string): Named[] => {
    const target = variableAt(program, scriptId, at, name);
    return target ? [[name, target]] : [];
  };
  const inExpr = (e: Expr): Named[] => {
    if (e.kind === "var") return variable(e.id, e.name);
    if (e.kind === "prop") return onNode(e.node, e.name);
    const called = e.kind === "call" && program.functions.find((f) => f.name === e.name);
    return called ? [[called.name, { kind: "function", scriptId, id: called.id }]] : [];
  };
  const inStmt = (s: Stmt): Named[] => {
    switch (s.kind) {
      case "let":
      case "set":
        return variable(s.id, s.name);
      case "forEach":
      case "count":
        return [[s.item, { kind: "local", scriptId, id: s.id }]];
      case "setProp":
      case "tween":
        return onNode(s.node, s.name);
      case "nodeCall":
      case "spawnIn":
        return onNode(s.node);
      case "clone":
        return s.node ? onNode(s.node) : [];
      default:
        return [];
    }
  };

  const named: Named[] = [];
  const add = (found: Named[]) => void named.push(...found);
  for (const g of globalsOf(program))
    if (g.id === id) add([[g.name, { kind: "variable", scriptId, id }]]);
  if (word)
    for (const g of program.globals) if (g.id === id) for (const e of valuesOf(g)) add(inExpr(e));
  for (const f of program.functions)
    if (f.id === id) add([[f.name, { kind: "function", scriptId, id }]]);
  for (const unit of unitsOf(program))
    if (unit.id === id && !program.scripts.some((s) => s.id === id))
      unit.params.forEach((p, index) => add([[p.name, { kind: "input", scriptId, id, index }]]));
  for (const { id: at, event } of program.scripts)
    if (at === id && event.kind === "signal" && !fromCopies(event)) add(onNode(event.node));
  mapProgram(program, {
    stmt: (s) => {
      if (s.id === id) {
        add(inStmt(s));
        // A call used as a statement is one block.
        const inside = word ? valuesOf(s) : s.kind === "expr" ? [s.expr] : [];
        for (const e of inside) add(inExpr(e));
      }
      return s;
    },
    expr: (e) => {
      if (e.id === id) add(inExpr(e));
      return e;
    },
  });
  if (!word) return named[0]?.[1];
  return named.find(([name]) => [name, codeName(name), identifierOf(name)].includes(word))?.[1];
}

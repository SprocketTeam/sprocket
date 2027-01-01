import {
  easeAt,
  SELF,
  type Ease,
  type Expr,
  type Program,
  type Script,
  type Stmt,
} from "@sprocket/lang";
import type { AnimationEvent } from "./keyframes.ts";
import {
  allNodes,
  baseScriptsFor,
  keptPropName,
  attachedTo,
  locateNode,
  scriptsOf,
  type Project,
  type PropValue,
  type SceneNode,
} from "./model.ts";
import { mapProgram } from "./refactor.ts";
import { defaultsOf } from "./style.ts";

/** A script that hears a Sprite's animation events, and what it calls that Sprite. */
export interface EventHandler {
  /** The script file that has it. */
  fileId: string;
  script: Script;
  sprite: ReadonlySet<string>;
}

type Props = Record<string, PropValue>;

/** The scripts in its scene that run on the Sprite's animation events. */
export function eventHandlers(project: Project, spriteId: string): EventHandler[] {
  const found = locateNode(project, spriteId);
  if (!found) return [];
  const own = new Set([SELF, found.node.name]);
  const byName = new Set([found.node.name]);
  // A script on several nodes waits for its own node's events by the first one's name.
  const names = (fileId: string, self: boolean) => {
    const first = attachedTo(project, fileId)[0]?.node.name;
    if (self) return first ? new Set([...own, first]) : own;
    return new Set([...byName].filter((name) => name !== first));
  };
  const files = [
    ...baseScriptsFor(project, found.node.type).map((ref) => ({ file: ref.script, sprite: own })),
    ...allNodes(found.scene.root).flatMap((node) =>
      scriptsOf(project, node).map((file) => ({
        file,
        sprite: names(file.id, node.id === spriteId),
      })),
    ),
  ];
  return files.flatMap(({ file, sprite }) =>
    file.program.scripts.flatMap((script) => {
      const { event, disabled } = script;
      const heard =
        !disabled &&
        event.kind === "signal" &&
        event.signal === "animationEvent" &&
        sprite.has(event.node);
      return heard ? [{ fileId: file.id, script, sprite }] : [];
    }),
  );
}

/** A block that changes one of the Sprite's props, each time it runs. */
export interface ScriptKey {
  /** The block and which of its runs this is, so it's the same key after it moves. */
  id: string;
  fileId: string;
  blockId: string;
  prop: string;
  /** When the prop has the value. A tween starts before it. */
  time: number;
  start?: number;
  /** Missing when it depends on the running game. */
  value?: PropValue;
  /** The value is written in the block, so it can be changed there. */
  editable: boolean;
}

interface Tween {
  from: number;
  to: number;
  start: number;
  seconds: number;
  ease: Ease;
}

// A script that loops more than this is only followed so far.
const MAX_STEPS = 2000;

type Playing = { name: string; events: readonly AnimationEvent[] };

/** What the Sprite's scripts change on it by `time`, as its animation plays past its events. */
export const changesAt = (
  handlers: readonly EventHandler[],
  sprite: SceneNode,
  animation: Playing,
  time: number,
): Props => follow(handlers, sprite, animation, time).changed;

/** Every change that the Sprite's scripts make to it up to `time`. */
export const scriptKeys = (
  handlers: readonly EventHandler[],
  sprite: SceneNode,
  animation: Playing,
  time: number,
): ScriptKey[] => follow(handlers, sprite, animation, time).keys;

/** Follows values, waits, tweens, and choices it can work out, and skips the rest. */
function follow(
  handlers: readonly EventHandler[],
  sprite: SceneNode,
  animation: Playing,
  time: number,
): { changed: Props; keys: ScriptKey[] } {
  const keys: ScriptKey[] = [];
  if (!handlers.length) return { changed: {}, keys };
  const base: Props = { ...defaultsOf(sprite.type), ...sprite.props };
  const changed: Props = {};
  const tweens = new Map<string, Tween>();
  let steps = 0;

  const read = (name: string, at: number): PropValue | undefined => {
    const tween = tweens.get(name);
    if (!tween) return changed[name] ?? base[name];
    const { from, to, start, seconds, ease } = tween;
    return at >= start + seconds ? to : from + (to - from) * easeAt(ease, (at - start) / seconds);
  };
  const write = (name: string, value: PropValue | undefined) => {
    if (value === undefined || typeof value !== typeof base[name]) return;
    tweens.delete(name);
    changed[name] = value;
  };

  const runs = new Map<string, number>();
  const note = (
    fileId: string,
    blockId: string,
    key: Pick<ScriptKey, "prop" | "time" | "start" | "value" | "editable">,
  ) => {
    if (!(key.prop in base)) return;
    const n = runs.get(blockId) ?? 0;
    runs.set(blockId, n + 1);
    keys.push({ id: `${blockId}:${n}`, fileId, blockId, ...key });
  };

  function* run(
    fileId: string,
    stmts: readonly Stmt[],
    names: ReadonlySet<string>,
    variables: ReadonlyMap<string, PropValue>,
    clock: { at: number },
  ): Generator<number, boolean> {
    const value = (expr: Expr) =>
      valueOf(expr, variables, (node, name) =>
        names.has(node) ? read(keptPropName(name), clock.at) : undefined,
      );
    for (const stmt of stmts) {
      if (++steps > MAX_STEPS) return false;
      if (stmt.disabled) continue;
      if (stmt.kind === "setProp" && names.has(stmt.node)) {
        const [prop, next] = [keptPropName(stmt.name), value(stmt.value)];
        const editable = isWritten(stmt.value);
        note(fileId, stmt.id, { prop, time: clock.at, value: next, editable });
        write(prop, next);
      } else if (stmt.kind === "nodeCall" && names.has(stmt.node)) {
        if (stmt.name !== "show" && stmt.name !== "hide") continue;
        const visible = stmt.name === "show";
        note(fileId, stmt.id, { prop: "visible", time: clock.at, value: visible, editable: true });
        write("visible", visible);
      } else if (stmt.kind === "tween") {
        const prop = keptPropName(stmt.name);
        const [from, to, seconds] = [read(prop, clock.at), value(stmt.to), value(stmt.seconds)];
        if (typeof seconds !== "number") continue;
        if (names.has(stmt.node)) {
          const [start, editable] = [clock.at, isWritten(stmt.to)];
          const end = start + Math.max(0, seconds);
          note(fileId, stmt.id, { prop, time: end, start, value: to, editable });
          if (typeof from === "number" && typeof to === "number") {
            write(prop, to);
            if (seconds > 0) tweens.set(prop, { from, to, start, seconds, ease: stmt.ease });
          }
        }
        if (stmt.wait) yield seconds;
      } else if (stmt.kind === "expr" && stmt.expr.kind === "call" && stmt.expr.name === "wait") {
        const seconds = stmt.expr.args[0] && value(stmt.expr.args[0]);
        if (typeof seconds !== "number") return false;
        yield seconds;
      } else if (stmt.kind === "if") {
        const condition = value(stmt.condition);
        if (typeof condition !== "boolean") continue;
        const branch = condition ? stmt.thenBody : stmt.elseBody;
        if (!(yield* run(fileId, branch, names, variables, clock))) return false;
      } else if (stmt.kind === "repeat") {
        const times = value(stmt.times);
        for (let i = 0; typeof times === "number" && i < times; i++)
          if (!(yield* run(fileId, stmt.body, names, variables, clock))) return false;
      } else if (stmt.kind === "forever" || stmt.kind === "while" || stmt.kind === "return")
        return false;
    }
    return true;
  }

  const tasks = animation.events.flatMap((event) =>
    handlers.flatMap(({ fileId, script, sprite: names }) => {
      if (script.event.kind !== "signal") return [];
      const { filter, params } = script.event;
      if (filter !== undefined && filter !== event.name) return [];
      const given = [event.name, animation.name];
      const variables = new Map(params.slice(0, 2).map((p, i) => [p.name, given[i]!]));
      const clock = { at: event.time };
      return [{ clock, steps: run(fileId, script.body, names, variables, clock) }];
    }),
  );
  while (tasks.length) {
    // The earliest goes first, and of two at once the one listed first.
    let next = 0;
    tasks.forEach((task, i) => {
      if (task.clock.at < tasks[next]!.clock.at) next = i;
    });
    const { clock, steps: script } = tasks[next]!;
    if (clock.at > time + 1e-9) break;
    const waited = script.next();
    if (waited.done) tasks.splice(next, 1);
    else clock.at += Math.max(0, waited.value);
  }
  for (const name of tweens.keys()) changed[name] = read(name, time)!;
  return { changed, keys };
}

const isWritten = (expr: Expr): boolean =>
  expr.kind === "number" ||
  expr.kind === "text" ||
  expr.kind === "boolean" ||
  (expr.kind === "unary" && expr.op === "negate" && expr.operand.kind === "number");

function written(id: string, value: PropValue): Expr | undefined {
  if (typeof value === "number") return { kind: "number", id, value };
  if (typeof value === "string") return { kind: "text", id, value };
  return typeof value === "boolean" ? { kind: "boolean", id, value } : undefined;
}

/** The program with another value in the block that a key is for. */
export function withKeyValue(program: Program, blockId: string, value: PropValue): Program {
  const replaced = (expr: Expr) => (isWritten(expr) && written(expr.id, value)) || expr;
  return mapProgram(program, {
    stmt: (stmt) => {
      if (stmt.id !== blockId) return stmt;
      if (stmt.kind === "setProp") return { ...stmt, value: replaced(stmt.value) };
      if (stmt.kind === "tween") return { ...stmt, to: replaced(stmt.to) };
      if (stmt.kind === "nodeCall" && typeof value === "boolean")
        return { ...stmt, name: value ? "show" : "hide" };
      return stmt;
    },
  });
}

/** An expression's value, or undefined when it depends on the running game. */
function valueOf(
  expr: Expr,
  variables: ReadonlyMap<string, PropValue>,
  prop: (node: string, name: string) => PropValue | undefined,
): PropValue | undefined {
  const of = (e: Expr) => valueOf(e, variables, prop);
  switch (expr.kind) {
    case "number":
    case "text":
    case "boolean":
      return expr.value;
    case "var":
      return variables.get(expr.name);
    case "prop":
      return prop(expr.node, expr.name);
    case "unary": {
      const value = of(expr.operand);
      if (expr.op === "not") return typeof value === "boolean" ? !value : undefined;
      return typeof value === "number" ? -value : undefined;
    }
    case "conditional": {
      const condition = of(expr.condition);
      if (typeof condition !== "boolean") return undefined;
      return of(condition ? expr.then : expr.otherwise);
    }
    case "binary":
      return combine(expr.op, of(expr.left), of(expr.right));
    default:
      return undefined;
  }
}

function combine(op: string, a: PropValue | undefined, b: PropValue | undefined) {
  if (a === undefined || b === undefined) return undefined;
  if (op === "==") return a === b;
  if (op === "!=") return a !== b;
  if (typeof a === "boolean" && typeof b === "boolean")
    return op === "and" ? a && b : op === "or" ? a || b : undefined;
  if (typeof a !== "number" || typeof b !== "number") return undefined;
  switch (op) {
    case "+":
      return a + b;
    case "-":
      return a - b;
    case "*":
      return a * b;
    case "/":
      return b === 0 ? undefined : a / b;
    case "%":
      return b === 0 ? undefined : a % b;
    case "<":
      return a < b;
    case ">":
      return a > b;
    case "<=":
      return a <= b;
    case ">=":
      return a >= b;
    default:
      return undefined;
  }
}

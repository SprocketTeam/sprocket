import {
  isAssetType,
  SELF,
  withoutDisabled,
  type Expr,
  type Program,
  type Stmt,
  type Type,
} from "./ast.ts";
import { bodiesOf, walkStmts } from "./check.ts";
import { fromCopies } from "./copies.ts";

export function usesSelf(program: Program): boolean {
  if (program.scripts.some((s) => s.event.kind === "cloned" && !s.disabled)) return true;
  return bodiesOf(withoutDisabled(program)).some((body) =>
    [...walkStmts(body)].some(
      (node) =>
        (node.kind === "clone" && !node.node) ||
        node.kind === "deleteClone" ||
        node.kind === "playSound" ||
        node.kind === "stopSound" ||
        ((node.kind === "prop" ||
          node.kind === "setProp" ||
          node.kind === "nodeCall" ||
          node.kind === "spawnIn" ||
          node.kind === "tween") &&
          node.node === SELF),
    ),
  );
}

// TypeScript would infer an empty list as `never[]` and a record literal as a nameless shape.
export function impliedType(value: Expr): Type | undefined {
  if (value.kind === "record") return { kind: "record", name: value.name };
  if (value.kind !== "list") return undefined;
  const named = (type: Type): boolean =>
    type.kind === "record" || isAssetType(type) || (type.kind === "list" && named(type.element));
  if (value.items.length === 0 || named(value.elementType))
    return { kind: "list", element: value.elementType };
  return undefined;
}

export function literalType(value: Expr): Type | undefined {
  if (value.kind === "number" || (value.kind === "unary" && value.op === "negate"))
    return { kind: "number" };
  if (value.kind === "text") return { kind: "text" };
  if (value.kind === "boolean") return { kind: "boolean" };
  return undefined;
}

/** The script variable a block changes: set, or changed in place (a field, an item, add to, delete). */
export function changedVariable(stmt: Stmt): string | undefined {
  const root = (expr: Expr): string | undefined =>
    expr.kind === "var"
      ? expr.name
      : expr.kind === "field" || expr.kind === "index"
        ? root(expr.target)
        : undefined;
  if (stmt.kind === "set") return stmt.name;
  if (stmt.kind === "setField" || stmt.kind === "setIndex") return root(stmt.target);
  if (
    stmt.kind === "expr" &&
    stmt.expr.kind === "call" &&
    (stmt.expr.name === "push" || stmt.expr.name === "removeAt") &&
    stmt.expr.args[0]
  )
    return root(stmt.expr.args[0]);
  return undefined;
}

/** The other nodes a script uses by name. */
export function usedNodes(program: Program): Set<string> {
  const used = new Set<string>();
  for (const { event } of program.scripts)
    if (event.kind === "signal" && !fromCopies(event)) used.add(event.node);
  for (const body of bodiesOf(withoutDisabled(program)))
    for (const node of walkStmts(body))
      if (
        (node.kind === "clone" ||
          node.kind === "prop" ||
          node.kind === "setProp" ||
          node.kind === "nodeCall" ||
          node.kind === "spawnIn" ||
          node.kind === "tween") &&
        node.node
      )
        used.add(node.node);
  return used;
}

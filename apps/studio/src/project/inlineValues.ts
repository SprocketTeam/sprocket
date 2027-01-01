import type { Program, Snapshot, Stmt, Value } from "@sprocket/lang";

const BODIES = ["thenBody", "elseBody", "body", "catchBody"] as const;

/** The variables a statement itself names, without the blocks inside it. */
function namesIn(stmt: Stmt): Set<string> {
  const names = new Set<string>();
  const walk = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== "object") return;
    const { kind, name } = value as { kind?: unknown; name?: unknown };
    if (kind === "var" && typeof name === "string") names.add(name);
    Object.values(value).forEach(walk);
  };
  if (stmt.kind === "let" || stmt.kind === "set") names.add(stmt.name);
  if (stmt.kind === "forEach" || stmt.kind === "count") names.add(stmt.item);
  for (const [key, value] of Object.entries(stmt))
    if (!(BODIES as readonly string[]).includes(key)) walk(value);
  return names;
}

const bodiesOf = (stmt: Stmt): Stmt[][] =>
  BODIES.flatMap((key) => {
    const body = (stmt as unknown as Record<string, Stmt[] | undefined>)[key];
    return body ? [body] : [];
  });

function inOrder(body: Stmt[]): Stmt[] {
  return body.flatMap((stmt) => [stmt, ...bodiesOf(stmt).flatMap(inOrder)]);
}

export type InlineValue = [name: string, value: Value];

/** While paused at `blockId`: the variables each block down to it uses, by the block's statement. */
export function inlineValues(
  program: Program,
  snapshot: Snapshot,
  blockId: string,
  aliases?: ReadonlyMap<string, string>,
): Map<string, InlineValue[]> {
  const found = new Map<string, InlineValue[]>();
  const locals = snapshot.tasks.find((t) => t.paused)?.frames.at(-1)?.locals ?? {};
  const values = new Map(Object.entries({ ...snapshot.globals, ...locals }));
  const bodies = [
    ...program.scripts.map((s) => s.body),
    ...program.functions.map((f) => f.body),
    ...(program.classes ?? []).flatMap((c) =>
      c.members.flatMap((m) => (m.kind === "field" ? [] : [m.body])),
    ),
  ];
  for (const body of bodies) {
    const stmts = inOrder(body);
    const at = stmts.findIndex((s) => (aliases?.get(s.id) ?? s.id) === blockId);
    if (at < 0) continue;
    for (const stmt of stmts.slice(0, at + 1)) {
      if (stmt.disabled) continue;
      const shown = [...namesIn(stmt)].flatMap((name): InlineValue[] =>
        values.has(name) ? [[name, values.get(name)]] : [],
      );
      if (shown.length) found.set(stmt.id, shown);
    }
    break;
  }
  return found;
}

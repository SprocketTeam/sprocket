import type { Program, Stmt } from "../ast.ts";
import { bodiesOf, check } from "../check.ts";
import type { PrintContext, ShortIf, TextSpans } from "../language.ts";
import { parseTypeScript } from "./parse.ts";
import { printPieces, type Kept, type Pieces } from "./print.ts";
import { commentsIn } from "./syntax.ts";

/**
 * The text for `program` with the layout of `text`, typed for an earlier version of it. What didn't
 * change stays as it was typed, and the rest prints. Undefined when the text doesn't read, or when
 * the result wouldn't read back as `program`.
 */
export function reformatTypeScript(
  text: string,
  program: Program,
  { scene, className, asyncFunctions, style }: PrintContext = {},
): string | undefined {
  const context = { scene, className, previous: program };
  const read = parseTypeScript(text, context);
  if (read.problem) return undefined;
  const print = (of: Program) =>
    printPieces(of, check(of, scene).asyncFunctions, scene, { className });
  const old = print(read.program);
  const next = print(program);
  const server = !!scene?.server;
  if (old.code === next.code && read.server === server) return text;
  const kept = keptFrom(text, read.units, idsIn(read.program), old, next);
  const { top } = program.comments ?? {};
  if (top === undefined || top !== read.program.comments?.top) kept.top = () => undefined;
  const waits = asyncFunctions ?? check(program, scene).asyncFunctions;
  const { code } = printPieces(program, waits, scene, { className, style }, kept);
  const again = parseTypeScript(code, context);
  if (again.problem || again.server !== server || print(again.program).code !== next.code)
    return undefined;
  return code;
}

type Printed = { header: string; pieces: Pieces };

interface Unit {
  /** From the comments above it. */
  start: number;
  from: number;
  to: number;
}

function keptFrom(
  text: string,
  units: TextSpans,
  ids: Set<string>,
  old: Printed,
  next: Printed,
): Kept {
  const places = unitsIn(text, units, ids);
  const sorted = [...places].sort(([, a], [, b]) => a.start - b.start || b.to - a.to);
  const twins = moved(places, old.pieces, next.pieces);
  const unitOf = (id: string) => (places.has(id) ? id : twins.get(id));
  const lineStart = (at: number) => text.lastIndexOf("\n", at - 1) + 1;
  const margin = (at: number) => /^[ \t]*/.exec(text.slice(lineStart(at), at))![0];
  const lines = (from: number, to: number) => {
    const indent = margin(from);
    return text
      .slice(from, to)
      .split("\n")
      .map((line, i) =>
        (i && line.startsWith(indent) ? line.slice(indent.length) : line).trimEnd(),
      );
  };
  /** The one just before it in the same body. */
  const beforeOf = (id: string) => {
    const { start } = places.get(id)!;
    return sorted.find(([, u]) => u.to <= start && !text.slice(u.to, start).trim())?.[0];
  };
  const bodyStart = ({ from, to }: Unit) =>
    sorted.find(([, u]) => u.start > from && u.to <= to)?.[1].start;
  const layoutOf = (unit: Unit): ShortIf | undefined => {
    const at = bodyStart(unit);
    if (at === undefined) return undefined;
    const head = text.slice(unit.from, at);
    if (head.trimEnd().endsWith("{")) return "braces";
    return /\n\s*$/.test(head) ? "nextLine" : "sameLine";
  };

  const votes = { jumps: new Map<ShortIf, number>(), others: new Map<ShortIf, number>() };
  const spaced = [0, 0];
  // How many end without a semicolon, and with one.
  const ended = [0, 0];
  const strings = text.replace(/^\s*(\/\/|\/?\*).*$/gm, "");
  const double = strings.match(/"[^"'\\\n]*"/g)?.length ?? 0;
  const single = strings.match(/'[^"'\\\n]*'/g)?.length ?? 0;
  for (const [id, unit] of places) {
    const piece = old.pieces.get(id)?.text;
    if (!piece) continue;
    if (piece.endsWith(";")) ended[text[unit.to - 1] === ";" ? 1 : 0]!++;
    const short = /^if \(.*\) \{\n {2}(.*)\n\}$/.exec(piece)?.[1];
    if (short && !/^(\/\/|let |if |for |while )/.test(short)) {
      const layout = layoutOf(unit);
      const kind = /^(return|break|continue)\b/.test(short) ? votes.jumps : votes.others;
      if (layout) kind.set(layout, (kind.get(layout) ?? 0) + 1);
    }
    const before = beforeOf(id);
    const above = before && old.pieces.get(before)?.text;
    if (
      above &&
      !above.startsWith("//") &&
      /^(if|for|while) /.test(above) &&
      !piece.startsWith("private ")
    )
      spaced[emptyLines(text, unit.start) ? 1 : 0]!++;
  }
  const most = (counts: Map<ShortIf, number>) => [...counts].sort(([, a], [, b]) => b - a)[0]?.[0];

  return {
    indent: /\{\n+([ \t]+)\S/.exec(text)?.[1] ?? "  ",
    header(printed) {
      if (printed !== old.header) return undefined;
      const end = headerEnd(text);
      return end ? text.slice(0, end).trimStart().split("\n") : undefined;
    },
    top(headerKept) {
      const from = headerEnd(text);
      const to = /^export default class/m.exec(text)?.index;
      if (!headerKept || to === undefined) return undefined;
      return text.slice(from, to).split("\n").slice(1, -1);
    },
    whole(id) {
      const unit = unitOf(id);
      if (!unit || old.pieces.get(unit)?.text !== next.pieces.get(id)?.text) return undefined;
      const { start, to } = places.get(unit)!;
      return lines(start, to);
    },
    head(id) {
      const unit = unitOf(id);
      const head = unit && old.pieces.get(unit)?.head;
      if (!head || head !== next.pieces.get(id)?.head) return undefined;
      const place = places.get(unit)!;
      const at = bodyStart(place);
      const typed = at === undefined ? "" : text.slice(place.start, at).trimEnd();
      // With nothing in its first part, the first body is an `else`'s.
      if (!typed.endsWith("{") || /\}\s*else\b/.test(typed)) return undefined;
      return lines(place.start, place.start + typed.length);
    },
    gap(id, before) {
      const unit = unitOf(id);
      if (!unit) return undefined;
      const { start } = places.get(unit)!;
      const last = beforeOf(unit);
      if (last === undefined) return undefined;
      return {
        lines: emptyLines(text, start),
        after: before !== undefined && unitOf(before) === last,
      };
    },
    position: (id) => places.get(id)?.start,
    shortIf(id, jumps) {
      const unit = unitOf(id);
      return (unit && layoutOf(places.get(unit)!)) || most(jumps ? votes.jumps : votes.others);
    },
    style: {
      ...(spaced[0] !== spaced[1] && { spaceBlocks: spaced[1]! > spaced[0]! }),
      ...(ended[0] !== ended[1] && { semicolons: ended[1]! > ended[0]! }),
      ...(double !== single && { singleQuotes: single > double }),
    },
  };
}

/** Each unit that's in the program, with the comments above it that aren't one themselves. */
function unitsIn(text: string, units: TextSpans, ids: Set<string>) {
  const comments = commentsIn(text);
  // A run of comments read as several blocks can't be told apart in the text.
  const real = [...units].filter(([id]) => ids.has(id) && !ids.has(`${id}~1`));
  const commentAt = (at: number) => comments.find((c) => c.from <= at && at < c.to);
  // Comment blocks and disabled ones are units, so they aren't about what's below them.
  const taken = new Set<number>();
  for (const [, { from, to }] of real)
    if (commentAt(from))
      for (const c of comments) if (c.to > from && c.from < to) taken.add(c.from);
  return new Map(
    real.map(([id, { from, to }]): [string, Unit] => {
      let start = commentAt(from)?.from ?? from;
      for (const c of comments.toReversed()) {
        if (c.to > start) continue;
        if (taken.has(c.from) || text.slice(c.to, start).trim()) break;
        start = c.from;
      }
      return [id, { start, from, to }];
    }),
  );
}

/** Statements that went to another body, paired by what they print. */
function moved(places: Map<string, Unit>, old: Pieces, next: Pieces) {
  const free = new Map<string, string[]>();
  for (const id of places.keys())
    if (!next.has(id)) {
      const text = old.get(id)?.text;
      if (text !== undefined) free.set(text, [...(free.get(text) ?? []), id]);
    }
  const twins = new Map<string, string>();
  for (const [id, { text }] of next) {
    const twin = places.has(id) ? undefined : free.get(text)?.shift();
    if (twin) twins.set(id, twin);
  }
  return twins;
}

function emptyLines(text: string, at: number) {
  const space = /\s*$/.exec(text.slice(0, at))![0];
  return Math.max(0, space.split("\n").length - 2);
}

/** Where the imports, or `"use server"`, end. */
function headerEnd(text: string) {
  let end = /^\s*(["'])use server\1;?/.exec(text)?.[0].length ?? 0;
  for (const found of text.matchAll(/^import\s[^;]*?from\s*["'][^"']+["'];?/gm))
    end = found.index + found[0].length;
  return end;
}

function idsIn(program: Program) {
  const ids = new Set<string>();
  const visit = (body: Stmt[]) => {
    for (const stmt of body) {
      ids.add(stmt.id);
      for (const inner of Object.values(stmt)) if (Array.isArray(inner)) visitAny(inner);
    }
  };
  const visitAny = (list: unknown[]) =>
    visit(list.filter((s): s is Stmt => !!s && typeof s === "object" && "kind" in s && "id" in s));
  for (const body of bodiesOf(program)) visit(body);
  for (const decl of [
    ...program.records,
    ...program.globals,
    ...program.functions,
    ...program.scripts,
    ...(program.stores ?? []),
    ...(program.classes ?? []).flatMap((c) => [c, ...c.members]),
  ])
    ids.add(decl.id);
  return ids;
}

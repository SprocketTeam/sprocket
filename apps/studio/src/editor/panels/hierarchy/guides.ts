import type { SettingValues } from "../../../settings.ts";

type Row = { key: string; depth: number };

const NONE: ReadonlyMap<string, readonly number[]> = new Map();

/**
 * The lines each row draws, by the depth of the row they come down from. "selected" leaves only the
 * ones that go down from a picked row, and from the rows above it to it, as in Godot.
 */
export function guidesOf(
  rows: readonly Row[],
  picked: readonly string[],
  lines: SettingValues["explorer.lines"],
): ReadonlyMap<string, readonly number[]> {
  if (lines === "off" || (lines === "selected" && !picked.length)) return NONE;
  if (lines === "all")
    return new Map(rows.map((r) => [r.key, Array.from({ length: r.depth }, (_, level) => level)]));
  const chosen = new Set(picked);
  const levelsOf = new Map<string, Set<number>>();
  const mark = (key: string, level: number) => {
    const levels = levelsOf.get(key);
    if (levels) levels.add(level);
    else levelsOf.set(key, new Set([level]));
  };
  rows.forEach((row, at) => {
    if (!chosen.has(row.key)) return;
    for (let i = at + 1; i < rows.length && rows[i]!.depth > row.depth; i++)
      mark(rows[i]!.key, row.depth);
    // Up from the picked row, a line goes on until the row it comes down from.
    let depth = row.depth;
    for (let i = at; i >= 0 && depth > 0; i--) {
      if (rows[i]!.depth < depth) depth = rows[i]!.depth;
      for (let level = 0; level < depth; level++) mark(rows[i]!.key, level);
    }
  });
  return new Map([...levelsOf].map(([key, levels]) => [key, [...levels].sort((a, b) => a - b)]));
}

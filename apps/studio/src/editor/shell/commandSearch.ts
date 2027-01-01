import type { Command } from "./commands.ts";
import { score } from "./projectSearch.ts";

type Searched = Pick<Command, "id" | "group" | "title" | "keywords">;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Commands with every word typed, in any order: titles that start with it first, then ones with words
 * that do, initials ("nf" for New Folder), the rest of the title, and last the group and keywords.
 */
export function searchCommands<C extends Searched>(
  commands: readonly C[],
  query: string,
  {
    titles = false,
    recent = [],
  }: {
    /** Only by title, for when commands are listed with other things. */
    titles?: boolean;
    /** Ids of ones picked before, newest first. Those come first when their title has the words. */
    recent?: readonly string[];
  } = {},
): C[] {
  const q = query.trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  if (!words.length) return [...commands];
  const starts = words.map((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${escaped(w)}`, "iu"));
  const rank = (c: C) => {
    const title = c.title.toLowerCase();
    if (title.startsWith(q)) return 0;
    if (starts.every((w) => w.test(title))) return 1;
    const inside = words.every((w) => title.includes(w));
    if (!inside && score(c.title, q)) return 2;
    if (titles) return -1;
    if (inside) return IN_TITLE;
    const named = `${c.group}: ${title}`.toLowerCase();
    if (words.every((w) => named.includes(w))) return 4;
    return words.every((w) => `${named} ${c.keywords ?? ""}`.toLowerCase().includes(w)) ? 5 : -1;
  };
  const used = (c: C, at: number) => {
    const i = at <= IN_TITLE ? recent.indexOf(c.id) : -1;
    return i < 0 ? at : i - recent.length;
  };
  return commands
    .map((c) => ({ c, at: rank(c) }))
    .filter(({ at }) => at >= 0)
    .map(({ c, at }) => ({ c, at: used(c, at) }))
    .sort((a, b) => a.at - b.at)
    .map(({ c }) => c);
}

const KEY = "sprocket:recent-commands";
const KEPT = 50;
const SHOWN = 5;
/** The lowest rank of a command whose title has what was typed. */
const IN_TITLE = 3;

/** The commands picked in the palette last, for its Recents. */
export const recentCommands = () => usedCommands().slice(0, SHOWN);

/** The commands picked in the palette, newest first. */
export function usedCommands(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function rememberCommand(id: string) {
  try {
    const next = [id, ...usedCommands().filter((other) => other !== id)].slice(0, KEPT);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // A convenience; losing it is fine.
  }
}

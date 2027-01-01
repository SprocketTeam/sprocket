const COMMENTED = /^(\s*)\/\/ ?/;
const OPEN = "([{";
const CLOSE = ")]}";

/** Each line's brackets that don't pair up on it, without the ones in text. */
function loose(line: string) {
  const plain = line
    .replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`/g, "")
    .replace(/\/\/.*$/, "");
  const opens: string[] = [];
  let closes = 0;
  for (const ch of plain)
    if (OPEN.includes(ch)) opens.push(ch);
    else if (CLOSE.includes(ch) && opens.pop() === undefined) closes++;
  return { opens: opens.length, closes };
}

/**
 * The lines to uncomment for the commented lines `from` to `to` (from 0) to be code again: what
 * they open, and the lines around them that hold them, like an event's first line and its brace.
 * Undefined when they aren't part of a commented block, or aren't all comments.
 */
export function linesToUncomment(lines: string[], from: number, to: number): number[] | undefined {
  const isComment = (i: number) => COMMENTED.test(lines[i] ?? "");
  for (let i = from; i <= to; i++) if (!isComment(i) && lines[i]!.trim()) return undefined;
  if (!isComment(from) || !isComment(to)) return undefined;
  let first = from;
  let last = to;
  while (first > 0 && isComment(first - 1)) first--;
  while (isComment(last + 1)) last++;
  const bare = (i: number) => lines[i]!.replace(COMMENTED, "$1");

  // Which line each line's opening brackets end on, and the other way around.
  const pairs: [open: number, close: number][] = [];
  const waiting: number[] = [];
  for (let i = first; i <= last; i++) {
    const { opens, closes } = loose(bare(i));
    for (let n = 0; n < closes; n++) {
      const open = waiting.pop();
      if (open !== undefined) pairs.push([open, i]);
    }
    for (let n = 0; n < opens; n++) waiting.push(i);
  }
  const wanted = new Set<number>();
  const add = (i: number) => {
    if (wanted.has(i)) return;
    wanted.add(i);
    for (const [open, close] of pairs) {
      if (open === i) add(close);
      if (close === i) add(open);
      if (open < i && i < close) add(open);
    }
    // An event's `@on(…)` goes with its method.
    if (i > first && /^\s*@/.test(bare(i - 1))) add(i - 1);
  };
  // The whole of a block that starts on a picked line, with its `else`.
  let end = to;
  for (let grew = true; grew;) {
    grew = false;
    for (const [open, close] of pairs)
      if (open >= from && open <= end && close > end) {
        end = close;
        grew = true;
      }
  }
  for (let i = from; i <= end; i++) add(i);
  if (/^\s*@/.test(bare(from)) && to === from && from < last)
    return linesToUncomment(lines, from + 1, from + 1);
  return wanted.size > to - from + 1 ? [...wanted].sort((a, b) => a - b) : undefined;
}

/** Where a commented line's slashes are, for taking them out. */
export function slashesOf(line: string): { at: number; length: number } | undefined {
  const match = COMMENTED.exec(line);
  return match ? { at: match[1]!.length, length: match[0].length - match[1]!.length } : undefined;
}

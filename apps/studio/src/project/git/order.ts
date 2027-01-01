// Fractional indexing (Figma's, and Rocicorp's CC0 `fractional-indexing`): keys sort as plain text,
// and there's always one between two others. The first letter says how long the whole part is.
const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const ZERO = DIGITS[0]!;
const LAST = DIGITS.at(-1)!;
const FIRST_KEY = `a${ZERO}`;
const LOWEST = `A${ZERO.repeat(26)}`;

const wholeLength = (head: string) =>
  head >= "a" ? head.charCodeAt(0) - 95 : 92 - head.charCodeAt(0);

const wholeOf = (key: string) => key.slice(0, wholeLength(key[0]!));

export const isOrderKey = (key: unknown): key is string =>
  typeof key === "string" &&
  key.length <= 500 &&
  /^[A-Za-z][0-9A-Za-z]+$/.test(key) &&
  key.length >= wholeLength(key[0]!) &&
  key !== LOWEST &&
  (key.length === wholeLength(key[0]!) || !key.endsWith(ZERO));

/** The fraction halfway between two; `b` missing means one. */
function midpoint(a: string, b: string | undefined): string {
  if (b !== undefined) {
    let n = 0;
    while ((a[n] ?? ZERO) === b[n]) n++;
    if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
  }
  const low = a ? DIGITS.indexOf(a[0]!) : 0;
  const high = b === undefined ? DIGITS.length : DIGITS.indexOf(b[0]!);
  if (high - low > 1) return DIGITS[Math.round((low + high) / 2)]!;
  if (b !== undefined && b.length > 1) return b[0]!;
  return DIGITS[low]! + midpoint(a.slice(1), undefined);
}

function step(whole: string, by: 1 | -1): string | undefined {
  const digits = whole.slice(1).split("");
  const [from, to] = by > 0 ? [LAST, ZERO] : [ZERO, LAST];
  let i = digits.length - 1;
  for (; i >= 0 && digits[i] === from; i--) digits[i] = to;
  const head = whole[0]!;
  if (i >= 0) {
    digits[i] = DIGITS[DIGITS.indexOf(digits[i]!) + by]!;
    return head + digits.join("");
  }
  if (by > 0) {
    if (head === "Z") return FIRST_KEY;
    if (head === "z") return undefined;
  } else {
    if (head === "a") return `Z${LAST}`;
    if (head === "A") return undefined;
  }
  const next = String.fromCharCode(head.charCodeAt(0) + by);
  return next + to.repeat(wholeLength(next) - 1);
}

/** A key after `a` and before `b`; either can be missing. */
export function keyBetween(a: string | undefined, b: string | undefined): string {
  if (a === undefined) {
    if (b === undefined) return FIRST_KEY;
    const whole = wholeOf(b);
    if (whole === LOWEST) return whole + midpoint("", b.slice(whole.length));
    if (whole < b) return whole;
    const before = step(whole, -1)!;
    return before === LOWEST ? before + midpoint("", undefined) : before;
  }
  const whole = wholeOf(a);
  const rest = a.slice(whole.length);
  if (b === undefined) return step(whole, 1) ?? whole + midpoint(rest, undefined);
  if (whole === wholeOf(b)) return whole + midpoint(rest, b.slice(whole.length));
  const next = step(whole, 1);
  return next !== undefined && next < b ? next : whole + midpoint(rest, undefined);
}

function keysBetween(a: string | undefined, b: string | undefined, count: number): string[] {
  if (count === 0) return [];
  if (b === undefined) {
    const keys: string[] = [];
    for (let at = a; keys.length < count;) keys.push((at = keyBetween(at, undefined)));
    return keys;
  }
  const middle = Math.floor(count / 2);
  const key = keyBetween(a, b);
  return [...keysBetween(a, key, middle), key, ...keysBetween(key, b, count - middle - 1)];
}

/** Sorts by key, then id, so two branches that made the same key still agree. */
export const compareOrder = (
  a: { order?: string; id: string },
  b: { order?: string; id: string },
) => {
  const [x, y] = [a.order ?? "~", b.order ?? "~"];
  return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

type Slot = { id: string; order: string };

/** The most of `slots` that are already in order, by their indexes. */
function longestRising(slots: (Slot | undefined)[], from: number, to: number): number[] {
  const tails: number[] = [];
  const before = new Map<number, number | undefined>();
  for (let i = from; i < to; i++) {
    const slot = slots[i];
    if (!slot) continue;
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (compareOrder(slots[tails[mid]!]!, slot) < 0) low = mid + 1;
      else high = mid;
    }
    before.set(i, tails[low - 1]);
    tails[low] = i;
  }
  const out: number[] = [];
  for (let at = tails.at(-1); at !== undefined; at = before.get(at)) out.unshift(at);
  return out;
}

/**
 * A key for each id, in order. Ids keep the keys they had in `known` (the first map wins) wherever
 * those are still in order; only the others get new ones, between their neighbors.
 */
export function orderKeys(
  ids: readonly string[],
  ...known: ((id: string) => string | undefined)[]
): string[] {
  const kept: (Slot | undefined)[] = ids.map(() => undefined);
  for (const keyOf of known) {
    const found = ids.map((id): Slot | undefined => {
      const order = keyOf(id);
      return isOrderKey(order) ? { id, order } : undefined;
    });
    for (let from = 0; from < ids.length;) {
      if (kept[from]) {
        from++;
        continue;
      }
      let to = from;
      while (to < ids.length && !kept[to]) to++;
      const [left, right] = [kept[from - 1], kept[to]];
      const fits = found.map((slot, i) =>
        slot &&
        i >= from &&
        i < to &&
        (!left || compareOrder(left, slot) < 0) &&
        (!right || compareOrder(slot, right) < 0)
          ? slot
          : undefined,
      );
      for (const i of longestRising(fits, from, to)) kept[i] = fits[i];
      from = to;
    }
  }
  const keys: string[] = [];
  for (let from = 0; from < ids.length;) {
    if (kept[from]) {
      keys.push(kept[from++]!.order);
      continue;
    }
    const left = keys.at(-1);
    let to = from;
    // Nothing fits between two equal keys, so the later ones get new keys too.
    while (to < ids.length && (!kept[to] || kept[to]!.order === left)) to++;
    keys.push(...keysBetween(left, kept[to]?.order, to - from));
    from = to;
  }
  return keys;
}

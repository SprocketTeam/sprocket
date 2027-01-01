// Takes the first number in what was typed, so "80 %" and "80]" read as 80.
export function typedNumber(text: string): number | undefined {
  const match = /[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i.exec(text);
  if (!match) return undefined;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : undefined;
}

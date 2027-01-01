/** What happened on each day, and how much in as many days before. */
export interface Series {
  days: number[];
  total: number;
  before: number;
}

const number = (value: number) => value.toLocaleString("en-US");

/** "1 view", "1,200 views". */
export const counted = (value: number, one: string) =>
  `${number(value)} ${value === 1 ? one : `${one}s`}`;

export function changeOf({ total, before }: Series, days: number) {
  const by = total - before;
  return {
    way: Math.sign(by) as -1 | 0 | 1,
    text: by
      ? `${number(Math.abs(by))} ${by > 0 ? "more" : "fewer"} than in the ${days} days before`
      : `The same as in the ${days} days before`,
  };
}

/** The top of the chart: a round number that every bar fits under. */
export function topOf(days: number[]): number {
  const most = Math.max(...days);
  if (most <= 4) return 4;
  const size = 10 ** Math.floor(Math.log10(most));
  return [1, 2, 4, 6, 8, 10].map((n) => n * size).find((n) => n >= most)!;
}

/** The days are in UTC, so everyone's chart has the same ones. */
export const dateOf = (day: number, month: "short" | "long" = "short") =>
  new Date(day * 86_400_000).toLocaleDateString("en-US", {
    day: "numeric",
    month,
    timeZone: "UTC",
  });

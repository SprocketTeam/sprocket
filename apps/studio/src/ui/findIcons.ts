/** The most icons listed at once, so opening the list stays quick. */
const MOST = 120;

/** Icons with every typed word in their name, whole-word starts first, line icons before filled, and short names first. */
export function findIcons(names: readonly string[], query: string): string[] {
  const words = query
    .toLowerCase()
    .split(/[\s-]+/)
    .filter(Boolean);
  const rank = (name: string) =>
    (words.length && !words.every((w) => name.split("-").some((part) => part.startsWith(w)))
      ? 2
      : 0) + (name.endsWith("-fill") ? 1 : 0);
  return names
    .filter((name) => words.every((w) => name.includes(w)))
    .map((name) => [rank(name), name] as const)
    .sort(([a, x], [b, y]) => a - b || (words.length ? x.length - y.length : 0))
    .slice(0, MOST)
    .map(([, name]) => name);
}

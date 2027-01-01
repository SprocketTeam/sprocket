const parse = (version: string) => {
  const [core = "", pre] = version.split(/-(.*)/s);
  return { parts: core.split(".").map(Number), pre };
};

/** Whether `a` comes before `b`, as `1.2.3` or `1.2.3-beta.1` (manifests can't hold other shapes). */
export function isOlderVersion(a: string, b: string) {
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) {
    const d = (x.parts[i] ?? 0) - (y.parts[i] ?? 0);
    if (d) return d < 0;
  }
  // A prerelease comes before its release.
  if (x.pre === undefined || y.pre === undefined) return x.pre !== undefined && y.pre === undefined;
  return x.pre.localeCompare(y.pre, undefined, { numeric: true }) < 0;
}

/** Whether a version is in a dependency's range: `1.2.3`, `^1.2.3`, `~1.2.3`, or `>=1.2.3`. */
export function versionInRange(version: string, range: string) {
  const [, operator = "", from = ""] = /^(\^|~|>=)?(.*)$/s.exec(range) ?? [];
  if (!operator) return version === from;
  if (isOlderVersion(version, from)) return false;
  const have = parse(version);
  const want = parse(from);
  const same = (count: number) => want.parts.slice(0, count).every((n, i) => n === have.parts[i]);
  // As npm does: a prerelease only counts for a range that starts at a prerelease of that version.
  if (have.pre !== undefined && !(want.pre !== undefined && same(3))) return false;
  if (operator === ">=") return true;
  if (operator === "~") return same(2);
  const firstNonZero = want.parts.findIndex((n) => n > 0);
  return same(firstNonZero < 0 ? 3 : firstNonZero + 1);
}

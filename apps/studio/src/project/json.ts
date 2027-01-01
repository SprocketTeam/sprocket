// JSON has no Infinity, NaN, or -0, so they're stored as `{ "$number": "Infinity" }` and read back.
const SPECIAL = new Set(["Infinity", "-Infinity", "NaN", "-0"]);

const encode = (_key: string, value: unknown) =>
  typeof value === "number" && (!Number.isFinite(value) || Object.is(value, -0))
    ? { $number: Object.is(value, -0) ? "-0" : String(value) }
    : value;

const decode = (key: string, value: unknown) => {
  if (key === "__proto__") return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const special = (value as { $number?: unknown }).$number;
  return typeof special === "string" && SPECIAL.has(special) && Object.keys(value).length === 1
    ? Number(special)
    : value;
};

export const toJson = (value: unknown, space?: number): string =>
  JSON.stringify(value, encode, space);

export const fromJson = <T>(text: string): T => JSON.parse(text, decode) as T;

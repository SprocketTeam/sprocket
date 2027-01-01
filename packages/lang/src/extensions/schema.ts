// A small part of JSON Schema, so an extension can say what goes in a contribution point it
// defines. Schemas come from extensions too, so there's no `pattern` (a regex could hang the
// studio) and no `$ref`. `additionalProperties: false` drops unknown keys instead of failing.

export type SchemaType = "string" | "number" | "integer" | "boolean" | "object" | "array" | "null";

export interface Schema {
  type?: SchemaType | SchemaType[];
  /** Shown in place of the generic message when this part fails. */
  errorMessage?: string;
  enum?: (string | number | boolean | null)[];
  const?: string | number | boolean | null;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean;
  items?: Schema;
  minItems?: number;
  maxItems?: number;
  /** At least one item matches. */
  contains?: Schema;
  /** Exactly one matches. Without `properties`, the value is what that one makes of it. */
  oneOf?: Schema[];
  anyOf?: Schema[];
  not?: Schema;
  /** The most characters the value may take as JSON. */
  maxSize?: number;
}

const KEYWORDS = new Set([
  "type",
  "errorMessage",
  "enum",
  "const",
  "minLength",
  "maxLength",
  "minimum",
  "maximum",
  "properties",
  "required",
  "additionalProperties",
  "items",
  "minItems",
  "maxItems",
  "contains",
  "oneOf",
  "anyOf",
  "not",
  "maxSize",
  "title",
  "description",
]);
const TYPES = new Set<SchemaType>([
  "string",
  "number",
  "integer",
  "boolean",
  "object",
  "array",
  "null",
]);
const isSchemaType = (v: unknown): v is SchemaType => [...TYPES].some((t) => t === v);
const MAX_DEPTH = 24;

export type Json = Record<string, unknown>;
export const isObject = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isScalar = (v: unknown) =>
  v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean";
const isCount = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

/** Checks that a schema only uses what `checkValue` understands. Returns a problem, if any. */
export function schemaProblem(input: unknown, depth = 0): string | undefined {
  if (depth > MAX_DEPTH) return "is nested too deeply";
  if (!isObject(input)) return "needs to be an object";
  for (const [key, value] of Object.entries(input)) {
    if (!KEYWORDS.has(key)) return `uses \`${key}\`, which isn't supported`;
    switch (key) {
      case "type": {
        const list = Array.isArray(value) ? value : [value];
        if (!list.length || list.some((t) => !isSchemaType(t)))
          return "has a type that isn't one of string, number, integer, boolean, object, array or null";
        break;
      }
      case "errorMessage":
      case "title":
      case "description":
        if (typeof value !== "string" || value.length > 300) return `has a ${key} that isn't text`;
        break;
      case "enum":
        if (!Array.isArray(value) || value.length > 200 || !value.every(isScalar))
          return "has an enum that isn't a list of values";
        break;
      case "const":
        if (!isScalar(value)) return "has a const that isn't a value";
        break;
      case "minimum":
      case "maximum":
        if (typeof value !== "number" || !Number.isFinite(value))
          return `has a ${key} that isn't a number`;
        break;
      case "minLength":
      case "maxLength":
      case "minItems":
      case "maxItems":
      case "maxSize":
        if (!isCount(value)) return `has a ${key} that isn't a count`;
        break;
      case "required":
        if (!Array.isArray(value) || !value.every((k) => typeof k === "string"))
          return "has required keys that aren't names";
        break;
      case "additionalProperties":
        if (typeof value !== "boolean") return "has additionalProperties that isn't true or false";
        break;
      case "properties": {
        if (!isObject(value)) return "has properties that aren't an object";
        for (const [name, schema] of Object.entries(value)) {
          const problem = schemaProblem(schema, depth + 1);
          if (problem) return `property \`${name}\` ${problem}`;
        }
        break;
      }
      case "items":
      case "contains":
      case "not": {
        const problem = schemaProblem(value, depth + 1);
        if (problem) return `${key} ${problem}`;
        break;
      }
      case "oneOf":
      case "anyOf": {
        if (!Array.isArray(value) || !value.length || value.length > 50)
          return `has ${key} that isn't a list of schemas`;
        for (const schema of value) {
          const problem = schemaProblem(schema, depth + 1);
          if (problem) return `${key} ${problem}`;
        }
        break;
      }
    }
  }
}

export type SchemaResult =
  | { ok: true; value: unknown }
  | { ok: false; path: string; message: string };

const typeOf = (v: unknown): SchemaType | undefined =>
  v === null
    ? "null"
    : Array.isArray(v)
      ? "array"
      : typeof v === "number"
        ? Number.isInteger(v)
          ? "integer"
          : "number"
        : typeof v === "string"
          ? "string"
          : typeof v === "boolean"
            ? "boolean"
            : typeof v === "object"
              ? "object"
              : undefined;

const NAMES: Record<SchemaType, string> = {
  string: "text",
  number: "a number",
  integer: "a whole number",
  boolean: "true or false",
  object: "an object",
  array: "a list",
  null: "null",
};

function sameType(value: unknown, type: SchemaType) {
  const actual = typeOf(value);
  return actual === type || (type === "number" && actual === "integer");
}

const join = (path: string, key: string | number) =>
  typeof key === "number" ? `${path}[${key}]` : path ? `${path}.${key}` : key;

/** Checks a value against a schema and copies out what it allows. */
export function checkValue(value: unknown, schema: Schema, path = ""): SchemaResult {
  const fail = (message: string): SchemaResult => ({
    ok: false,
    path,
    message: schema.errorMessage ?? message,
  });
  const inner = (result: SchemaResult): SchemaResult =>
    !result.ok && schema.errorMessage && result.path === path
      ? { ...result, message: schema.errorMessage }
      : result;

  if (schema.maxSize !== undefined) {
    let size: number;
    try {
      size = JSON.stringify(value)?.length ?? 0;
    } catch {
      return fail("can't be saved as JSON");
    }
    if (size > schema.maxSize) return fail(`is too big (over ${schema.maxSize} characters)`);
  }
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => sameType(value, t)))
      return fail(`needs to be ${types.map((t) => NAMES[t]).join(" or ")}`);
  }
  if (schema.const !== undefined && value !== schema.const)
    return fail(`needs to be ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.some((v) => v === value))
    return fail(`needs to be one of ${schema.enum.map((v) => JSON.stringify(v)).join(", ")}`);

  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength)
      return fail(
        schema.minLength === 1 ? "can't be empty" : `needs at least ${schema.minLength} characters`,
      );
    if (schema.maxLength !== undefined && value.length > schema.maxLength)
      return fail(`can be up to ${schema.maxLength} characters`);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return fail("needs to be a number");
    if (schema.minimum !== undefined && value < schema.minimum)
      return fail(`needs to be at least ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum)
      return fail(`can be at most ${schema.maximum}`);
  }

  let out: unknown = value;
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems)
      return fail(
        schema.minItems === 1 ? "can't be empty" : `needs at least ${schema.minItems} items`,
      );
    if (schema.maxItems !== undefined && value.length > schema.maxItems)
      return fail(`can have up to ${schema.maxItems} items`);
    if (schema.items) {
      const items: unknown[] = [];
      for (const [i, item] of value.entries()) {
        const checked = checkValue(item, schema.items, join(path, i));
        if (!checked.ok) return checked;
        items.push(checked.value);
      }
      out = items;
    }
    if (schema.contains && !value.some((item) => checkValue(item, schema.contains!).ok))
      return fail("doesn't have an item it needs");
  }

  if (isObject(value)) {
    for (const key of schema.required ?? [])
      if (value[key] === undefined) return fail(`needs \`${key}\``);
    if (schema.properties) {
      const copy: Json = {};
      for (const [key, item] of Object.entries(value)) {
        const property = schema.properties[key];
        if (!property) {
          if (schema.additionalProperties !== false && item !== undefined)
            copy[key] = structuredClone(item);
          continue;
        }
        if (item === undefined) continue;
        const checked = checkValue(item, property, join(path, key));
        if (!checked.ok) return checked;
        copy[key] = checked.value;
      }
      out = copy;
    } else if (schema.additionalProperties === false) out = {};
  }

  if (schema.oneOf) {
    const matches = schema.oneOf
      .map((option) => checkValue(value, option, path))
      .filter((r) => r.ok);
    if (matches.length !== 1)
      return fail(matches.length ? "matches more than one kind" : "isn't any kind it can read");
    if (!schema.properties && schema.items === undefined) out = matches[0]?.value;
  }
  if (schema.anyOf) {
    const match = schema.anyOf.map((option) => checkValue(value, option, path)).find((r) => r.ok);
    if (!match) return fail("isn't any kind it can read");
    if (!schema.properties && schema.items === undefined) out = match.value;
  }
  if (schema.not && checkValue(value, schema.not, path).ok) return fail("isn't allowed");

  if (out === value && (isObject(value) || Array.isArray(value))) out = structuredClone(value);
  return inner({ ok: true, value: out });
}

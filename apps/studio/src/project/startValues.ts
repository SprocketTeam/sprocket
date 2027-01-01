import type { Expr, Program, RecordDecl, Type, Value } from "@sprocket/lang";
import { newId } from "../id";
import { fitsType, publicData, type FieldValue, type SceneNode } from "./model.ts";

/** What an expression is without running anything; undefined when it isn't written out in full. */
export function writtenValue(expr: Expr): Value | undefined {
  switch (expr.kind) {
    case "number":
    case "text":
    case "boolean":
      return expr.value;
    case "unary": {
      const value = expr.op === "negate" ? writtenValue(expr.operand) : undefined;
      return typeof value === "number" ? -value : undefined;
    }
    case "list": {
      const items: Value[] = [];
      for (const item of expr.items) {
        const value = writtenValue(item);
        if (value === undefined) return undefined;
        items.push(value);
      }
      return items;
    }
    case "record": {
      const fields: Record<string, Value> = {};
      for (const field of expr.fields) {
        const value = writtenValue(field.value);
        if (value === undefined) return undefined;
        fields[field.name] = value;
      }
      return fields;
    }
    default:
      return undefined;
  }
}

/** The expression that writes a value out; parts of `old` that already say it are kept. */
export function writeValue(
  value: Value,
  type: Type | undefined,
  records: readonly { name: string; fields: readonly { name: string; type: Type }[] }[],
  old?: Expr,
): Expr | undefined {
  if (old && JSON.stringify(writtenValue(old)) === JSON.stringify(value)) return old;
  if (typeof value === "number") return { kind: "number", id: newId(), value };
  if (typeof value === "string") return { kind: "text", id: newId(), value };
  if (typeof value === "boolean") return { kind: "boolean", id: newId(), value };
  if (Array.isArray(value)) {
    if (type?.kind !== "list") return undefined;
    const before = old?.kind === "list" ? old : undefined;
    const items: Expr[] = [];
    for (const [i, item] of value.entries()) {
      const same = before?.items.find(
        (e) => !items.includes(e) && JSON.stringify(writtenValue(e)) === JSON.stringify(item),
      );
      const written = same ?? writeValue(item, type.element, records, before?.items[i]);
      if (!written) return undefined;
      items.push(written);
    }
    return { kind: "list", id: before?.id ?? newId(), elementType: type.element, items };
  }
  const record = type?.kind === "record" && records.find((r) => r.name === type.name);
  if (!record || typeof value !== "object" || value === null) return undefined;
  const given = value as Record<string, Value>;
  const fields: { name: string; value: Expr }[] = [];
  for (const { name, type: fieldType } of record.fields) {
    const written =
      given[name] === undefined ? undefined : writeValue(given[name], fieldType, records);
    if (!written) return undefined;
    fields.push({ name, value: written });
  }
  return { kind: "record", id: newId(), name: record.name, fields };
}

/** What a public list or record starts at: the first of these nodes' own value, or what the script writes. */
export function publicDataStart(
  { id, program }: { id: string; program: Program },
  name: string,
  records: readonly RecordDecl[],
  nodes: readonly (Pick<SceneNode, "fields"> | null | undefined)[],
): FieldValue | undefined {
  const type = publicData(program).find((f) => f.name === name)?.type;
  const start = program.globals.find((g) => g.name === name)?.value;
  if (!type || !start) return undefined;
  const values = [...nodes.map((n) => n?.fields?.[id]?.[name]), writtenValue(start)];
  return values.find((v) => fitsType(v, type, records)) as FieldValue | undefined;
}

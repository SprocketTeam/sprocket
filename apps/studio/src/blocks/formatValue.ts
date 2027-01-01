import { ObjectValue, StoreHandle, type Expr, type Value } from "@sprocket/lang";

// Without Blockly, because the debugger's code is in every exported page.

export function formatValue(value: Value, nested = false): string {
  if (value === undefined) return "undefined";
  if (typeof value === "string") return nested ? JSON.stringify(value) : value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof StoreHandle) return `storage ${value.name}`;
  if (value instanceof ObjectValue) return `${value.className} ${formatValue(value.fields, true)}`;
  if (Array.isArray(value)) return `[${value.map((v) => formatValue(v, true)).join(", ")}]`;
  const fields = Object.entries(value).map(([k, v]) => `${k}: ${formatValue(v, true)}`);
  return fields.length ? `{ ${fields.join(", ")} }` : "{}";
}

/** A literal starting value as text (`4`, `"hi"`, `[1, 2]`), or undefined when it's computed. */
export function literalText(expr: Expr): string | undefined {
  switch (expr.kind) {
    case "number":
    case "boolean":
      return String(expr.value);
    case "text":
      return JSON.stringify(expr.value);
    case "list": {
      const items = expr.items.map(literalText);
      return items.every((t) => t !== undefined) ? `[${items.join(", ")}]` : undefined;
    }
    default:
      return undefined;
  }
}

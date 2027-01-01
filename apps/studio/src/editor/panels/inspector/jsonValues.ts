import type { Type } from "@sprocket/lang";

export type Json = unknown;

export const isRecord = (v: Json): v is Record<string, Json> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function parse(text: string): Json {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** What Add puts in a list of this type: zeros, empty text, and every field of a record. */
export function blankOf(
  type: Type | undefined,
  records: readonly { name: string; fields: readonly { name: string; type: Type }[] }[],
): Json {
  switch (type?.kind) {
    case "number":
      return 0;
    case "boolean":
      return false;
    case "text":
    case "color":
    case "image":
    case "font":
    case "sound":
    case "scene":
      return "";
    case "list":
      return [];
    case "record": {
      const record = records.find((r) => r.name === type.name);
      return Object.fromEntries(
        (record?.fields ?? []).map((f) => [f.name, blankOf(f.type, records)]),
      );
    }
    default:
      return null;
  }
}

export const jsonItemName = (text: string) => {
  const item = parse(text);
  if (!isRecord(item))
    return typeof item === "string" || typeof item === "number" ? String(item) : "";
  const first = Object.values(item).find((v) => typeof v === "string" || typeof v === "number");
  return first === undefined ? "Item" : String(first);
};

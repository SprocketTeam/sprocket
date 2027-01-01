import type { Permission } from "@sprocket/lang";

/** What this browser's user allowed an extension. Grants belong to the user, not to projects. */
export interface GrantRecord {
  granted: Permission[];
  reviewedAt?: number;
  disabled?: boolean;
}

const KEY = "sprocket:extension-grants";

function load(): Record<string, GrantRecord> {
  if (typeof localStorage === "undefined") return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return typeof parsed === "object" && parsed ? parsed : {};
  } catch {
    return {};
  }
}

let records = load();

export function grantRecord(id: string): GrantRecord | undefined {
  return records[id];
}

export function saveGrantRecord(id: string, record: GrantRecord) {
  records = { ...records, [id]: record };
  localStorage.setItem(KEY, JSON.stringify(records));
}

export function forgetGrantRecord(id: string) {
  const { [id]: _, ...rest } = records;
  records = rest;
  localStorage.setItem(KEY, JSON.stringify(records));
}

import { isRecord } from "../isRecord.ts";

// What the cloud server accepts (ADR 0043), apart from the database so it can be tested.

const KEY = /^\$cloud:[\w.$]{1,200}$/;
export const LIMITS = {
  /** Requests per person per hour. */
  requests: 1200,
  /** Characters in one value's JSON. */
  value: 200_000,
  /** Values one project keeps. */
  keys: 100,
  body: 1_000_000,
};

/** What a request asks to change: each key's new JSON, or null to remove it. */
export function readChanges(body: unknown): Record<string, string | null> | string {
  if (!isRecord(body) || !isRecord(body.values)) return "Send { values }.";
  const changes: Record<string, string | null> = {};
  for (const [key, value] of Object.entries(body.values)) {
    if (!KEY.test(key)) return `${key} isn't a cloud variable's key.`;
    if (value !== null && typeof value !== "string") return "Each value is JSON text, or null.";
    if (typeof value === "string") {
      if (value.length > LIMITS.value) return `${key} is too big to keep in the cloud.`;
      try {
        JSON.parse(value);
      } catch {
        return `${key} isn't JSON.`;
      }
    }
    changes[key] = value;
  }
  return changes;
}

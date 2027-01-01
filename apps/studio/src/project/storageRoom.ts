import { timelineKey } from "./files.ts";
import { toJson } from "./json.ts";

// localStorage holds about 5 MB for all projects together, and a Timeline is whole copies.
const TIMELINE_BUDGET = 1_000_000;

export function isQuotaError(error: unknown) {
  return (
    error instanceof DOMException && (error.name === "QuotaExceededError" || error.code === 22)
  );
}

/** The newest entries whose JSON fits the Timeline budget, always at least the last one. */
export function timelineToStore<T>(timeline: T[]): string {
  let start = 0;
  let json = toJson(timeline);
  while (json.length > TIMELINE_BUDGET && start < timeline.length - 1) {
    start += Math.max(1, Math.floor((timeline.length - start) / 4));
    json = toJson(timeline.slice(start));
  }
  return json;
}

/** Sets `key`, dropping Timelines (other projects' first, then `workspace`'s) until it fits. */
export function setItemMakingRoom(key: string, value: string, workspace = "") {
  try {
    localStorage.setItem(key, value);
    return;
  } catch (error) {
    if (!isQuotaError(error)) throw error;
  }
  const own = timelineKey(workspace);
  const timelines = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? "")
    .filter((k) => k.startsWith(timelineKey("")) && k !== own && k !== key)
    .concat(own === key ? [] : [own]);
  let lastError: unknown;
  for (const doomed of timelines) {
    localStorage.removeItem(doomed);
    try {
      localStorage.setItem(key, value);
      return;
    } catch (error) {
      if (!isQuotaError(error)) throw error;
      lastError = error;
    }
  }
  throw lastError ?? new DOMException("Storage is full", "QuotaExceededError");
}

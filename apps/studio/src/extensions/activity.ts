import type { Permission } from "@sprocket/lang";
import { useSyncExternalStore } from "react";
import { emit } from "../listeners.ts";
import { addLog } from "./logs.ts";

export type Outcome = "allowed" | "blocked" | "info";

export interface Activity {
  time: number;
  action: string;
  permission?: Permission;
  outcome: Outcome;
  count: number;
}

const KEY = "sprocket:extension-activity";
const MAX = 200;
const REPEAT_WINDOW = 60_000;
const EMPTY: Activity[] = [];

let log: Record<string, Activity[]> = load();
const listeners = new Set<() => void>();

function load(): Record<string, Activity[]> {
  if (typeof localStorage === "undefined") return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return typeof parsed === "object" && parsed ? parsed : {};
  } catch {
    return {};
  }
}

let pending: ReturnType<typeof setTimeout> | undefined;
function persist() {
  pending ??= setTimeout(flush, 1000);
}
function flush() {
  clearTimeout(pending);
  pending = undefined;
  try {
    localStorage.setItem(KEY, JSON.stringify(log));
  } catch {
    // Storage full; the log stays until the page closes.
  }
}
if (typeof window !== "undefined") window.addEventListener("pagehide", flush);

function changed() {
  emit(listeners);
  persist();
}

/** `quiet` keeps it out of the Logs tab: things that happen all the time, or that you just did. */
export function record(
  id: string,
  entry: Omit<Activity, "time" | "count">,
  { quiet = false } = {},
) {
  if (!quiet || entry.outcome === "blocked")
    addLog(id, entry.action, entry.outcome === "blocked" ? "blocked" : "info");
  const list = log[id] ?? [];
  const last = list[0];
  const now = Date.now();
  const repeat =
    last &&
    last.action === entry.action &&
    last.permission === entry.permission &&
    last.outcome === entry.outcome &&
    now - last.time < REPEAT_WINDOW;
  const next = repeat
    ? [{ ...last, time: now, count: last.count + 1 }, ...list.slice(1)]
    : [{ ...entry, time: now, count: 1 }, ...list].slice(0, MAX);
  log = { ...log, [id]: next };
  changed();
}

export function clearActivity(id: string) {
  const { [id]: _, ...rest } = log;
  log = rest;
  changed();
}

export function lastUsed(id: string, permission: Permission) {
  return log[id]?.find((a) => a.permission === permission && a.outcome === "allowed")?.time;
}

export function useActivity(id: string): Activity[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => log[id] ?? EMPTY,
    () => EMPTY,
  );
}

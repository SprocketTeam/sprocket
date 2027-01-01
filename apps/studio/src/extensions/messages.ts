import { useEffect, useSyncExternalStore } from "react";
import { kept } from "../hot.ts";
import { emit } from "../listeners.ts";

// What extensions and the studio say to each other, for the Messages tab in Devtools. Nothing is
// kept while no tab shows it, and what's kept is a short copy with private values hidden.

export interface MessageLine {
  id: number;
  time: number;
  extension: string;
  from: "extension" | "studio";
  kind: string;
  /** On one line. */
  text: string;
  /** As JSON. */
  detail: string;
  refused?: boolean;
}

type Message = { type: string; call?: number; [key: string]: unknown };

const MAX = 500;
const MAX_TEXT = 160;
const MAX_STRING = 500;
const MAX_ITEMS = 50;
const MAX_DEPTH = 8;
const MAX_VALUE = 8000;
const TOLD_EVERY = 100;
const NONE: readonly MessageLine[] = [];

const log = kept(import.meta.hot, "log", () => ({
  watchers: 0,
  next: 1,
  lines: [] as MessageLine[],
  shown: NONE,
  waiting: undefined as ReturnType<typeof setTimeout> | undefined,
  listeners: new Set<() => void>(),
  // What each connection's calls were, so an answer is hidden by what it answers.
  calls: new WeakMap<object, Map<string, string>>(),
}));

const SECRET_NAME =
  /token|secret|passw|passcode|api[-_]?key|private[-_]?key|authorization|cookie|credential|session[-_]?id/i;
const SECRET_TEXT =
  /\b(?:bearer|basic)\s+[\w.~+/=-]{8,}|\beyJ[\w-]{8,}[\w.-]*|\b(?:gh[a-z]_|github_pat_|sk-|sk_|pk_|xox[a-z]-|AKIA|AIza)[\w-]{8,}/gi;
// A name and its value in text, like JSON inside a string.
const SECRET_PAIR = new RegExp(
  `((?:${SECRET_NAME.source})[\\w-]*\\\\?["']?\\s*[:=]\\s*\\\\?["']?)[^"',;&\\s\\\\}]+`,
  "gi",
);
const QUERY_VALUE = /([?&#][^=&#\s"]{1,80}=)[^&#\s"]+/g;
const URL_LOGIN = /(:\/\/)[^/@\s"]+@/g;
const HIDDEN = "(hidden)";

const clean = (text: string) =>
  text
    .replace(URL_LOGIN, `$1${HIDDEN}@`)
    .replace(QUERY_VALUE, `$1${HIDDEN}`)
    .replace(SECRET_TEXT, HIDDEN)
    .replace(SECRET_PAIR, `$1${HIDDEN}`);

const size = (value: unknown) =>
  typeof value === "string" ? `(hidden, ${value.length} characters)` : HIDDEN;

/** A small copy that can be kept and shown. */
function brief(value: unknown): unknown {
  let left = MAX_VALUE;
  const visit = (value: unknown, depth: number): unknown => {
    if (typeof value === "string") {
      const room = Math.max(0, Math.min(MAX_STRING, left));
      left -= Math.min(value.length, room) + 2;
      return value.length > room ? `${clean(value.slice(0, room))}…` : clean(value);
    }
    left -= 8;
    if (value === null || typeof value === "number" || typeof value === "boolean") return value;
    if (typeof value !== "object") return value === undefined ? undefined : `(${typeof value})`;
    if (depth >= MAX_DEPTH || left <= 0) return "…";
    if (Array.isArray(value)) {
      const items: unknown[] = [];
      for (const item of value) {
        if (items.length >= MAX_ITEMS || left <= 0) {
          items.push(`… ${value.length - items.length} more`);
          break;
        }
        items.push(visit(item, depth + 1));
      }
      return items;
    }
    const entries: [string, unknown][] = [];
    for (const [key, item] of Object.entries(value)) {
      if (entries.length >= MAX_ITEMS || left <= 0) {
        entries.push(["…", "more"]);
        break;
      }
      left -= key.length;
      entries.push([
        clean(key.slice(0, 200)),
        SECRET_NAME.test(key) ? HIDDEN : visit(item, depth + 1),
      ]);
    }
    return Object.fromEntries(entries);
  };
  return visit(value, 0);
}

/** The names of what's kept, without the values. */
const namesOf = (values: unknown) =>
  typeof values === "object" && values
    ? Object.fromEntries(Object.entries(values).map(([key, value]) => [key, size(value)]))
    : values;

// Values that can be anything a person keeps or copied, so they never show.
const PRIVATE: Record<string, string[]> = {
  "account-fetch": ["body"],
  "clipboard-write": ["text"],
  fetch: ["body"],
  "storage-set": ["value"],
};

/** The parts of an answer that are safe to show, by what it answers. */
function answer(kind: string | undefined, value: unknown): unknown {
  if (value === undefined) return undefined;
  switch (kind) {
    case undefined:
      return "(hidden, asked before this tab opened)";
    case "clipboard-read":
    case "storage-get":
      return value === null ? null : size(value);
    case "account-fetch":
    case "fetch": {
      const { body, ...rest } = value as Record<string, unknown>;
      return { ...rest, ...(body !== undefined && { body: size(body) }) };
    }
    case "variables-read": {
      const { values, ...rest } = value as Record<string, unknown>;
      return { ...rest, values: namesOf(values) };
    }
    default:
      return value;
  }
}

function tell() {
  log.waiting = undefined;
  log.shown = log.lines.toReversed();
  emit(log.listeners);
}

/** Whether a tab shows messages now. Ask first, so a message costs nothing when none does. */
export const watchingMessages = () => log.watchers > 0;

/** `connection` is the extension's side of the calls; `refused` keeps only what it tried. */
export function logMessage(
  connection: { id: string },
  from: MessageLine["from"],
  message: Message | undefined,
  { refused = false } = {},
) {
  const calls = log.calls.get(connection) ?? new Map<string, string>();
  log.calls.set(connection, calls);
  let kind = message?.type ?? "not accepted";
  let shown: unknown;
  if (message) {
    const { type, call, ...rest } = message;
    const other = from === "studio" ? "extension" : "studio";
    if (type === "reply" || type === "result") {
      const key = `${other}:${call}`;
      const asked = calls.get(key);
      calls.delete(key);
      if (asked) kind = `${type} to ${asked}`;
      shown = { ...rest, ...("value" in rest && { value: answer(asked, rest.value) }) };
    } else {
      if (call !== undefined) calls.set(`${from}:${call}`, type);
      const hidden = PRIVATE[type];
      if (type === "variables-write") shown = { ...rest, values: namesOf(rest.values) };
      else
        shown = hidden
          ? Object.fromEntries(
              Object.entries(rest).map(([key, value]) => [
                key,
                hidden.includes(key) && value !== undefined ? size(value) : value,
              ]),
            )
          : rest;
    }
  }
  const value = refused || !message ? {} : brief(shown);
  const text = JSON.stringify(value);
  log.lines.push({
    id: log.next++,
    time: Date.now(),
    extension: connection.id,
    from,
    kind,
    text: text === "{}" ? "" : text.slice(0, MAX_TEXT),
    detail: JSON.stringify(value, null, 2),
    ...((refused || !message) && { refused: true }),
  });
  if (log.lines.length > MAX) log.lines.splice(0, log.lines.length - MAX);
  log.waiting ??= setTimeout(tell, TOLD_EVERY);
}

export function clearMessages() {
  log.lines = [];
  clearTimeout(log.waiting);
  tell();
}

/** Keeps messages until the function it returns is called. */
export function watchMessages() {
  // Calls made while nothing watched weren't seen, so old ones could name the wrong thing.
  if (!log.watchers++) log.calls = new WeakMap();
  let watching = true;
  return () => {
    if (watching) log.watchers--;
    watching = false;
  };
}

/** Newest first. */
export const allMessages = () => log.shown;

const subscribe = (listener: () => void) => {
  log.listeners.add(listener);
  return () => log.listeners.delete(listener);
};

/** The messages, kept while `on`. */
export function useMessages(on: boolean) {
  useEffect(() => (on ? watchMessages() : undefined), [on]);
  return useSyncExternalStore(subscribe, allMessages, () => NONE);
}

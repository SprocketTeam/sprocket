import type { LogLevel } from "@sprocket/lang";
import { useSyncExternalStore } from "react";
import { emit } from "../listeners.ts";

// What extensions did and wrote since the studio opened, for the Logs tab in Devtools. Each
// extension's Activity is the record that's kept.

export interface LogLine {
  time: number;
  extension: string;
  text: string;
  level: LogLevel | "blocked";
  /** How many times in a row. */
  count: number;
}

const MAX = 500;
const TOLD_EVERY = 100;
const NONE: readonly LogLine[] = [];

let lines: LogLine[] = [];
let shown = NONE;
let waiting: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function tell() {
  waiting = undefined;
  shown = lines.toReversed();
  emit(listeners);
}

export function addLog(extension: string, text: string, level: LogLine["level"]) {
  const time = Date.now();
  const last = lines.at(-1);
  if (last && last.extension === extension && last.text === text && last.level === level)
    lines[lines.length - 1] = { ...last, time, count: last.count + 1 };
  else lines.push({ time, extension, text, level, count: 1 });
  if (lines.length > MAX) lines.splice(0, lines.length - MAX);
  waiting ??= setTimeout(tell, TOLD_EVERY);
}

export function clearLogs() {
  lines = [];
  clearTimeout(waiting);
  tell();
}

/** Newest first. */
export const allLogs = () => shown;

export const useLogs = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    allLogs,
    () => NONE,
  );

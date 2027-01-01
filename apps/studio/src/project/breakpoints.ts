import { parseExpressionText, type Expr } from "@sprocket/lang";
import { useSyncExternalStore } from "react";
import { emit } from "../listeners.ts";
import { findScript } from "./model.ts";
import { store } from "./store.ts";

/** Block ids to pause at, by script id. Kept per project in this browser, like VS Code's. */
export type Breakpoints = Record<string, string[]>;

/** A breakpoint's condition, as typed, by script id then block id. */
export type Conditions = Record<string, Record<string, string>>;

const key = (workspace: string) => `sprocket:breakpoints:${workspace}`;
const logsKey = (workspace: string) => `sprocket:logpoints:${workspace}`;
const watchKey = (workspace: string) => `sprocket:watch:${workspace}`;
const conditionsKey = (workspace: string) => `sprocket:breakpoint-conditions:${workspace}`;
const listeners = new Set<() => void>();
let loadedFor = "";
let current: Breakpoints = {};
let conditions: Conditions = {};
/** What a logpoint prints, as typed; its block is in `current` too. */
let logs: Conditions = {};
/** An expression pinned in the Debugger, and the script its names are from when it's one block's. */
export interface Watched {
  text: string;
  scriptId?: string;
}

let watched: Watched[] = [];

function load<T>(storageKey: string): T | Record<string, never> {
  try {
    return JSON.parse(localStorage.getItem(storageKey) ?? "{}") as T;
  } catch {
    return {};
  }
}

function loaded() {
  const { workspace } = store.state;
  if (loadedFor !== workspace) {
    loadedFor = workspace;
    current = load<Breakpoints>(key(workspace));
    conditions = load<Conditions>(conditionsKey(workspace));
    logs = load<Conditions>(logsKey(workspace));
    // They were only their text before.
    const list = load<(string | Watched)[]>(watchKey(workspace));
    watched = Array.isArray(list)
      ? list.map((one) => (typeof one === "string" ? { text: one } : one))
      : [];
  }
}

export function getBreakpoints(): Breakpoints {
  loaded();
  return current;
}

export function getConditions(): Conditions {
  loaded();
  return conditions;
}

export function getLogs(): Conditions {
  loaded();
  return logs;
}

/** Expressions pinned in the Debugger. */
export function getWatched(): Watched[] {
  loaded();
  return watched;
}

const sameWatched = (a: Watched, b: Watched) => a.text === b.text && a.scriptId === b.scriptId;

export function setWatched(next: Watched[]) {
  loaded();
  watched = next.filter((one, i) => next.findIndex((other) => sameWatched(one, other)) === i);
  try {
    localStorage.setItem(watchKey(loadedFor), JSON.stringify(watched));
  } catch {
    // A convenience; losing it is fine.
  }
  emit(listeners);
}

function save(next: Breakpoints, nextConditions = conditions, nextLogs = logs) {
  current = next;
  conditions = nextConditions;
  logs = nextLogs;
  try {
    localStorage.setItem(key(loadedFor), JSON.stringify(next));
    localStorage.setItem(conditionsKey(loadedFor), JSON.stringify(nextConditions));
    localStorage.setItem(logsKey(loadedFor), JSON.stringify(nextLogs));
  } catch {
    // A convenience; losing it is fine.
  }
  emit(listeners);
}

function withText(all: Conditions, scriptId: string, blockId: string, text: string): Conditions {
  const { [blockId]: _, ...others } = all[scriptId] ?? {};
  const own = text ? { ...others, [blockId]: text } : others;
  const { [scriptId]: _script, ...rest } = all;
  return Object.keys(own).length ? { ...rest, [scriptId]: own } : rest;
}

export const conditionOf = (scriptId: string, blockId: string) =>
  getConditions()[scriptId]?.[blockId] ?? "";

export const logOf = (scriptId: string, blockId: string) => getLogs()[scriptId]?.[blockId] ?? "";

/** An expression typed in the Debugger, read against its script's names, or what's wrong with it. */
export function parseCondition(
  scriptId: string,
  text: string,
): { expr: Expr; problem?: undefined } | { expr?: undefined; problem: string } {
  const previous = findScript(store.state.project, scriptId)?.script.program;
  const parsed = parseExpressionText(text, { previous });
  return parsed.problem ? { problem: parsed.problem.message } : parsed;
}

function withBreakpoint(scriptId: string, blockId: string): Breakpoints {
  const all = getBreakpoints();
  const list = all[scriptId] ?? [];
  return list.includes(blockId) ? all : { ...all, [scriptId]: [...list, blockId] };
}

/** Sets a breakpoint's condition (empty for none), adding the breakpoint if it isn't there. */
export function setCondition(scriptId: string, blockId: string, text: string) {
  const next = withBreakpoint(scriptId, blockId);
  save(next, withText(conditions, scriptId, blockId, text.trim()));
}

/** Sets what a logpoint prints. Empty makes an existing one a plain breakpoint. */
export function setLog(scriptId: string, blockId: string, text: string) {
  if (!text.trim() && !hasBreakpoint(scriptId, blockId)) return;
  const next = withBreakpoint(scriptId, blockId);
  save(next, conditions, withText(logs, scriptId, blockId, text.trim()));
}

export const hasBreakpoint = (scriptId: string, blockId: string) =>
  getBreakpoints()[scriptId]?.includes(blockId) ?? false;

export function toggleBreakpoint(scriptId: string, blockId: string) {
  const all = getBreakpoints();
  const list = all[scriptId] ?? [];
  const next = list.includes(blockId) ? list.filter((id) => id !== blockId) : [...list, blockId];
  const { [scriptId]: _, ...rest } = all;
  save(
    next.length ? { ...rest, [scriptId]: next } : rest,
    withText(conditions, scriptId, blockId, ""),
    withText(logs, scriptId, blockId, ""),
  );
}

export function clearBreakpoints() {
  save({}, {}, {});
}

const editListeners = new Set<() => void>();
let editing: { scriptId: string; blockId: string; what: "condition" | "log" } | null = null;

/** Asks the Debugger to open a breakpoint's condition for typing. */
export function editCondition(scriptId: string, blockId: string) {
  editing = { scriptId, blockId, what: "condition" };
  emit(editListeners);
}

/** Asks the Debugger to open what a logpoint prints for typing. */
export function editLog(scriptId: string, blockId: string) {
  editing = { scriptId, blockId, what: "log" };
  emit(editListeners);
}

export function stopEditingCondition() {
  editing = null;
  emit(editListeners);
}

const subscribeEditing = (listener: () => void) => {
  editListeners.add(listener);
  return () => {
    editListeners.delete(listener);
  };
};
const getEditing = () => editing;

/** Called when a condition is opened for typing, or closed. */
export const onEditCondition = subscribeEditing;
export const editingCondition = getEditing;

export function useEditingCondition() {
  return useSyncExternalStore(subscribeEditing, getEditing, getEditing);
}

export function onBreakpointsChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const subscribe = (listener: () => void) => {
  const stopBreakpoints = onBreakpointsChange(listener);
  // Another project has its own.
  const stopStore = store.subscribe(listener);
  return () => {
    stopBreakpoints();
    stopStore();
  };
};

export function useBreakpoints(): Breakpoints {
  return useSyncExternalStore(subscribe, getBreakpoints, getBreakpoints);
}

export function useConditions(): Conditions {
  return useSyncExternalStore(subscribe, getConditions, getConditions);
}

export const useLogs = () => useSyncExternalStore(subscribe, getLogs, getLogs);
export const useWatched = () => useSyncExternalStore(subscribe, getWatched, getWatched);

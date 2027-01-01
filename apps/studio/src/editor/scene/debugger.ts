import type { Report, Snapshot, Value } from "@sprocket/lang";
import { useSyncExternalStore } from "react";
import { emit } from "../../listeners.ts";
import { formatValue } from "../../blocks/formatValue.ts";
import {
  getBreakpoints,
  getConditions,
  getLogs,
  parseCondition,
  type Watched,
} from "../../project/breakpoints.ts";
import type { AppSession } from "../../project/session.ts";
import { store } from "../../project/store.ts";
import { markDebuggerReveal } from "../panels/scriptView.ts";
import { hasDebugger } from "../shell/workspaces.ts";

/** Where the app stopped: a breakpoint, or the next block after Step or Pause. */
export interface Paused {
  scriptId: string;
  blockId: string;
  /** The node whose script it is (a clone's original for a clone). */
  node: string;
  snapshot: Snapshot;
}

let session: AppSession | null = null;
let paused: Paused | null = null;
const listeners = new Set<() => void>();

/** Shows the block where the debugger is, without switching a script tab's view. */
export function revealPaused(scriptId: string, blockId: string) {
  store.reveal(scriptId, blockId);
  const seq = store.state.reveal?.seq;
  if (seq !== undefined) markDebuggerReveal(seq);
}

function setPaused(next: Paused | null) {
  if (next === paused) return;
  paused = next;
  emit(listeners);
}

/** The runner hands over each play, so the debugger can reach its scripts. */
export function attachSession(next: AppSession | null) {
  session = next;
  if (!next) setPaused(null);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const onPausedChange = subscribe;
export const getPaused = () => paused;
export const usePaused = () => useSyncExternalStore(subscribe, getPaused, getPaused);

// A breakpoint is on a block; the interpreter steps by program node, and a few blocks stand
// for nodes with other ids (the analysis's aliases).
function nodeIds(scriptId: string, blockId: string): string[] {
  const aliases = store.state.analyses[scriptId]?.aliases;
  const ids = [blockId];
  for (const [nodeId, block] of aliases ?? []) if (block === blockId) ids.push(nodeId);
  return ids;
}

let breakpointsOn = true;

/** Puts the breakpoints on every running script; again whenever scripts restart or they change. */
export function applyBreakpoints() {
  if (!session) return;
  const all = getBreakpoints();
  const conditions = getConditions();
  const logs = getLogs();
  breakpointsOn = hasDebugger();
  for (const { scriptId, runtime, node } of session.scripts) {
    runtime.breakpoints.clear();
    runtime.conditions.clear();
    runtime.logs.clear();
    if (!breakpointsOn) continue;
    runtime.onLog = (report) =>
      report.ok
        ? store.log(node.name, formatValue(report.value), "log", { scriptId, blockId: "" })
        : store.log(node.name, `Logpoint: ${report.message}`, "error", { scriptId, blockId: "" });
    for (const blockId of all[scriptId] ?? []) {
      const text = conditions[scriptId]?.[blockId];
      const parsed = text ? parseCondition(scriptId, text) : undefined;
      const logText = logs[scriptId]?.[blockId];
      const log = logText ? parseCondition(scriptId, logText) : undefined;
      for (const id of nodeIds(scriptId, blockId)) {
        runtime.breakpoints.add(id);
        if (parsed?.expr) runtime.conditions.set(id, parsed.expr);
        if (log?.expr) runtime.logs.set(id, log.expr);
      }
    }
  }
}

const pausedScript = () => session?.scripts.find((s) => s.runtime.state === "paused");

/** While a script is paused, nothing in the app moves, like Godot. */
export const isPaused = () => !!pausedScript();

/** Reads where the app is paused, after each frame or event; `moved` when it ran on since. */
export function syncPaused(moved = false) {
  const found = pausedScript();
  if (!found) return setPaused(null);
  const nodeId = found.runtime.currentNode ?? "";
  const blockId = store.state.analyses[found.scriptId]?.aliases.get(nodeId) ?? nodeId;
  const same = paused?.scriptId === found.scriptId && paused.blockId === blockId;
  if (same && !moved) return;
  setPaused({
    scriptId: found.scriptId,
    blockId,
    node: found.node.name,
    snapshot: found.runtime.inspect(),
  });
}

/** Changes a variable while paused (in a frame, 0 the innermost, or a script variable), then shows it. */
export function setVariable(name: string, value: Value, frame?: number) {
  const found = pausedScript();
  if (!found || !paused || !found.runtime.setPausedVariable(name, value, frame)) return false;
  setPaused({ ...paused, snapshot: found.runtime.inspect() });
  return true;
}

/** A watched expression where the app is paused, in a frame (0 the innermost). */
export function evaluateHere(text: string, frame: number): Report | undefined {
  const found = pausedScript();
  if (!found) return;
  const parsed = parseCondition(found.scriptId, text);
  if (!parsed.expr) return { ok: false, nodeId: "", message: parsed.problem };
  return found.runtime.evaluatePaused(parsed.expr, frame);
}

/** A watched expression while the app runs, or undefined when only a pause can show it. */
export function evaluateRunning({ text, scriptId }: Watched): Report | undefined {
  const running = session?.scripts ?? [];
  const { activeScript } = store.state;
  const first = scriptId ?? activeScript;
  const order = scriptId
    ? running.filter((s) => s.scriptId === scriptId)
    : running.toSorted((a, b) => Number(b.scriptId === first) - Number(a.scriptId === first));
  const tried = new Set<string>();
  for (const { scriptId: id, runtime } of order) {
    if (tried.has(id)) continue;
    tried.add(id);
    const { expr } = parseCondition(id, text);
    const report = expr && runtime.evaluateLive(expr);
    if (report?.ok) return report;
  }
  return undefined;
}

export function resume() {
  pausedScript()?.runtime.resume();
  syncPaused(true);
}

/** Breakpoints go on and off with the workspace's Debugger, and a project paused in it runs on. */
export function followWorkspace() {
  const before = breakpointsOn;
  applyBreakpoints();
  if (!before || breakpointsOn) return;
  for (const { runtime } of session?.scripts ?? []) runtime.runOn();
  syncPaused(true);
}

/** Runs one block, into a function it calls, then pauses again. */
export function stepInto() {
  pausedScript()?.runtime.step();
  syncPaused(true);
}

/** Runs one block at this level, a function it calls included. */
export function stepOver() {
  pausedScript()?.runtime.stepOver();
  syncPaused(true);
}

/** Finishes the function it's in, then pauses in what called it. */
export function stepOut() {
  pausedScript()?.runtime.stepOut();
  syncPaused(true);
}

/** Pauses at the next block any script runs. */
export function pauseAll() {
  for (const { runtime } of session?.scripts ?? []) runtime.pause();
}

export const canPause = () => !!session && !paused;

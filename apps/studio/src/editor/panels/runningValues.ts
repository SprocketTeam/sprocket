import type { Report, Value } from "@sprocket/lang";
import { useEffect, useState } from "react";
import type { Watched } from "../../project/breakpoints.ts";
import { useStudio } from "../../project/store.ts";
import { evaluateRunning } from "../scene/debugger.ts";
import { currentSession } from "../scene/runner.ts";

const NONE: (Report | undefined)[] = [];

const same = (a: unknown, b: unknown) => {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
};

/** What each watched expression is while the app runs, read a few times a second. */
export function useRunningValues(watched: Watched[], on: boolean) {
  const running = useStudio((s) => s.running) && on && watched.length > 0;
  const [values, setValues] = useState(NONE);
  useEffect(() => {
    if (!running) return;
    const read = () => {
      const next = watched.map(evaluateRunning);
      setValues((prev) =>
        prev.length === next.length && next.every((value, i) => same(value, prev[i])) ? prev : next,
      );
    };
    read();
    const timer = setInterval(read, 100);
    return () => clearInterval(timer);
  }, [running, watched]);
  return running ? values : NONE;
}

export interface RunningScript {
  key: string;
  scriptId: string;
  node: string;
  globals: Record<string, Value>;
}

// Clones share their original's node id, so a key also counts them.
function scriptsNow() {
  const counts = new Map<string, number>();
  return (currentSession()?.scripts ?? []).map(({ scriptId, node, runtime }) => {
    const id = `${scriptId}:${node.id}`;
    const n = counts.get(id) ?? 0;
    counts.set(id, n + 1);
    return { key: `${id}:${n}`, scriptId, node: node.name, runtime };
  });
}

const readScripts = (): RunningScript[] =>
  scriptsNow()
    .map(({ runtime, ...script }) => ({ ...script, globals: runtime.inspect().globals }))
    .filter(({ globals }) => Object.keys(globals).length);

const NO_SCRIPTS: RunningScript[] = [];

/** Each running script's variables, read a few times a second while `on`. */
export function useRunningScripts(on: boolean) {
  const running = useStudio((s) => s.running) && on;
  const [scripts, setScripts] = useState(NO_SCRIPTS);
  const read = () =>
    setScripts((prev) => {
      const next = readScripts();
      return same(next, prev) ? prev : next;
    });
  useEffect(() => {
    if (!running) return;
    read();
    const timer = setInterval(read, 200);
    return () => clearInterval(timer);
  }, [running]);
  const write = (key: string, name: string, value: Value) => {
    const script = scriptsNow().find((s) => s.key === key);
    script?.runtime.writeGlobal(name, value);
    read();
    return !!script;
  };
  return { scripts: running ? scripts : NO_SCRIPTS, write };
}

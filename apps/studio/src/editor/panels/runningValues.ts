import type { Report } from "@sprocket/lang";
import { useEffect, useState } from "react";
import type { Watched } from "../../project/breakpoints.ts";
import { useStudio } from "../../project/store.ts";
import { evaluateRunning } from "../scene/debugger.ts";

const NONE: (Report | undefined)[] = [];

const same = (a: Report | undefined, b: Report | undefined) => {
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

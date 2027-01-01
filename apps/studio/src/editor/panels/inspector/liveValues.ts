import { useOnStop } from "../../scene/playChanges.ts";
import { useEffect, useState } from "react";
import type { Value } from "@sprocket/lang";
import { useStudio } from "../../../project/store.ts";
import { currentSession } from "../../scene/runner.ts";

function readGlobals(nodeId: string, key: string) {
  const session = currentSession();
  return Object.fromEntries(
    key
      .split(",")
      .map((id) => [id, session?.runtimeOn(id, nodeId)?.inspect().globals] as const)
      .filter(([, g]) => g),
  ) as Record<string, Record<string, Value>>;
}

const sameOr = <T>(prev: T, next: T) =>
  JSON.stringify(prev) === JSON.stringify(next) ? prev : next;

// Re-reads the running program every few frames; the runtime doesn't announce changes.
export function useLiveGlobals(nodeId: string, scriptIds: string[]) {
  const running = useStudio((s) => s.running);
  const [globals, setGlobals] = useState<Record<string, Record<string, Value>>>({});
  const key = scriptIds.join(",");
  useEffect(() => {
    if (!running) {
      setGlobals({});
      return;
    }
    const read = () => setGlobals((prev) => sameOr(prev, readGlobals(nodeId, key)));
    read();
    const timer = setInterval(read, 200);
    return () => clearInterval(timer);
  }, [running, key, nodeId]);
  // After an edit, so the field shows what was written without waiting for the next read.
  const refresh = () => setGlobals((prev) => sameOr(prev, readGlobals(nodeId, key)));
  return { globals, refresh };
}

// A `*` on a value changed in the Inspector while the game runs. It turns gray once the game
// changes the value again, so a change a script overwrites each frame still shows it was made.
// Only values the project also saves can outlive the run, and "When the Game Stops" decides that.
export function useChangedWhileRunning(value: unknown, running: boolean, saved = false) {
  const [edited, setEdited] = useState<{ value: unknown; overwritten: boolean } | null>(null);
  const onStop = useOnStop();
  if (edited && !running) setEdited(null);
  else if (edited && !edited.overwritten && edited.value !== value)
    setEdited({ ...edited, overwritten: true });
  const label =
    !saved || onStop === "discard"
      ? "Temporary change"
      : onStop === "keep"
        ? "Changed while running (saved)"
        : "Changed while running";
  return {
    marker: edited
      ? {
          label: edited.overwritten ? `${label}, then changed by the game` : label,
          overwritten: edited.overwritten,
        }
      : undefined,
    note: (v: unknown) => {
      if (running) setEdited({ value: v, overwritten: false });
    },
  };
}

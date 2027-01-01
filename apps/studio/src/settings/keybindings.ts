import { createLocalStorage } from "@ui-sdk/core";
import { useSyncExternalStore } from "react";
import { checkKeybindings, type Keybindings } from "./schema.ts";
import { emit } from "../listeners.ts";

const saved = createLocalStorage("sprocket:keybindings");
const listeners = new Set<() => void>();

function load(): Keybindings {
  try {
    return checkKeybindings(JSON.parse(saved.get() ?? "null")) ?? {};
  } catch {
    return {};
  }
}

let bindings = load();

let fromElsewhere = false;
/** Whether the change being heard is one another tab saved. */
export const reboundInAnotherTab = () => fromElsewhere;

if (typeof window !== "undefined") {
  const stop = saved.subscribe(() => {
    const next = load();
    if (JSON.stringify(next) === JSON.stringify(bindings)) return;
    bindings = next;
    fromElsewhere = true;
    emit(listeners);
    fromElsewhere = false;
  });
  import.meta.hot?.dispose(stop);
}

export function getKeybindings(): Keybindings {
  return bindings;
}

export function setKeybindings(next: Keybindings) {
  bindings = next;
  const kept = Object.keys(next).length ? saved.set(JSON.stringify(next)) : saved.remove();
  if (!kept && typeof window !== "undefined")
    console.warn("Failed to save keybindings to browser storage");
  emit(listeners);
}

export function onKeybindingsChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function hotkeysFor<T extends string>(
  id: string,
  defaults: readonly T[] = [],
  from: Keybindings = bindings,
): T[] {
  return (from[id] as T[] | undefined) ?? [...defaults];
}

export function useKeybindings(): Keybindings {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => bindings,
    () => bindings,
  );
}

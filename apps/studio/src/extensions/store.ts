import { useSyncExternalStore } from "react";
import { emit } from "../listeners.ts";
import { NETWORKING } from "../networking/ids.ts";

// Extensions whose code comes with the studio, but that people install themselves, like any other
// from the store. A project that uses one works without it being installed.

const FROM_STORE = new Set([NETWORKING]);
const KEY = "sprocket:store-extensions";

const listeners = new Set<() => void>();

function read(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

let installed = new Set(typeof localStorage === "undefined" ? [] : read());

export const isFromStore = (id: string) => FROM_STORE.has(id);

/** Anything that isn't from the store is there because it was installed, or is part of Sprocket. */
export const isInstalled = (id: string) => !FROM_STORE.has(id) || installed.has(id);

export function setInstalled(id: string, on: boolean) {
  if (!FROM_STORE.has(id) || installed.has(id) === on) return;
  installed = new Set(on ? [...installed, id] : [...installed].filter((other) => other !== id));
  try {
    localStorage.setItem(KEY, JSON.stringify([...installed]));
  } catch {
    // Then it's only until the page closes.
  }
  emit(listeners);
}

/** `isInstalled`, again whenever that changes. */
export function useInstalled() {
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => installed,
    () => installed,
  );
  return isInstalled;
}

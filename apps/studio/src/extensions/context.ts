import type { TestValue } from "@sprocket/lang";
import { useSyncExternalStore } from "react";
import { emit } from "../listeners.ts";

const listeners = new Set<() => void>();
let keys: Record<string, Record<string, TestValue | null>> = {};
let version = 0;

export function setContext(extension: string, key: string, value: TestValue | null) {
  if (keys[extension]?.[key] === value) return;
  keys = { ...keys, [extension]: { ...keys[extension], [key]: value } };
  version++;
  emit(listeners);
}

export function clearContext(extension: string) {
  if (!keys[extension]) return;
  const { [extension]: _, ...rest } = keys;
  keys = rest;
  version++;
  emit(listeners);
}

/** Whether an extension's `when` clause holds now. No clause always holds. */
export function evaluateWhen(extension: string, when: string | undefined): boolean {
  if (!when) return true;
  const own = keys[extension] ?? {};
  return when.split("&&").every((part) => {
    const term = part.trim();
    const negated = term.startsWith("!");
    const value = own[negated ? term.slice(1) : term];
    const truthy =
      value !== undefined && value !== null && value !== false && value !== 0 && value !== "";
    return negated ? !truthy : truthy;
  });
}

/** Re-renders when any extension's context changes. */
export function useContextVersion() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
    () => 0,
  );
}

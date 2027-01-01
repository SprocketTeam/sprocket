import type { StatusBarUpdate } from "@sprocket/lang";
import { useSyncExternalStore } from "react";
import { emit } from "../listeners.ts";

const listeners = new Set<() => void>();
let overrides: Record<string, StatusBarUpdate> = {};

const key = (extension: string, item: string) => `${extension}\u0000${item}`;

export function updateStatusItem(extension: string, item: string, update: StatusBarUpdate) {
  const k = key(extension, item);
  overrides = { ...overrides, [k]: { ...overrides[k], ...update } };
  emit(listeners);
}

export function clearStatusItems(extension: string) {
  overrides = Object.fromEntries(
    Object.entries(overrides).filter(([k]) => !k.startsWith(`${extension}\u0000`)),
  );
  emit(listeners);
}

export function statusOverride(
  all: Record<string, StatusBarUpdate>,
  extension: string,
  item: string,
): StatusBarUpdate | undefined {
  return all[key(extension, item)];
}

export function useStatusOverrides() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => overrides,
    () => overrides,
  );
}

import { useSyncExternalStore } from "react";
import { createRequest } from "../extensions/requests.ts";
import { emit } from "../listeners.ts";

let pending: string | null = null;
const listeners = new Set<() => void>();

export type SettingsScope = "user" | "project";

/** Which settings the Settings tab shows: yours, or the open project's. */
export const settingsScope = createRequest<SettingsScope>("user");

export function showSettingsCategory(category: string) {
  settingsScope.set("user");
  pending = category;
  emit(listeners);
}

/** Scrolls to one setting, by its id. */
export const showSetting = (id: string) => showSettingsCategory(`#setting-${id}`);

export function takePendingCategory() {
  pending = null;
}

export function usePendingCategory() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => pending,
    () => null,
  );
}

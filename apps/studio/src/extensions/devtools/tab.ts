import { useSyncExternalStore } from "react";
import { emit } from "../../listeners.ts";

export const LOGS = "logs";
export const PERFORMANCE = "performance";
export const MESSAGES = "messages";
const KEY = "sprocket:devtools-tab";

let current = LOGS;
try {
  current = localStorage.getItem(KEY) ?? LOGS;
} catch {
  // No storage: it starts on Logs.
}
const listeners = new Set<() => void>();

export const tabOf = (extension: string, panel: string) => `${extension}/${panel}`;

export function showDevtoolsTab(tab: string) {
  current = tab;
  try {
    localStorage.setItem(KEY, tab);
  } catch {
    // Remembering the tab is a convenience.
  }
  emit(listeners);
}

export const useDevtoolsTab = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => LOGS,
  );

import { useSyncExternalStore } from "react";
import { emit } from "../listeners.ts";

export type DevEventKind = "signal" | "run" | "stop" | "page" | "check" | "note";

export interface DevEvent {
  id: number;
  at: number;
  kind: DevEventKind;
  text: string;
  detail?: string;
}

const LIMIT = 300;
let events: DevEvent[] = [];
let next = 1;
const listeners = new Set<() => void>();

// Cheap enough to call from the engine; a no-op outside dev.
export function devLog(kind: DevEventKind, text: string, detail?: string) {
  if (!import.meta.env.DEV) return;
  events = [...events.slice(-(LIMIT - 1)), { id: next++, at: Date.now(), kind, text, detail }];
  emit(listeners);
}

export function clearDevLog() {
  events = [];
  emit(listeners);
}

export function useDevLog(): DevEvent[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => events,
    () => events,
  );
}

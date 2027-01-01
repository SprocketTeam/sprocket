import { useSyncExternalStore } from "react";
import { emit } from "../listeners.ts";

let open = false;
const listeners = new Set<() => void>();

export function setAboutOpen(next: boolean) {
  open = next;
  emit(listeners);
}

export const openAbout = () => setAboutOpen(true);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function useAboutOpen() {
  return useSyncExternalStore(
    subscribe,
    () => open,
    () => false,
  );
}

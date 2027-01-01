import { useSyncExternalStore } from "react";
import { emit } from "./listeners.ts";

export type LoadStep = readonly [label: string, run: () => unknown];

export interface LoadState {
  label: string;
  done: number;
  total: number;
  /** Held on screen by Sprocket Devtools after every step finished. */
  held?: boolean;
}

const initial: LoadState = { label: "Loading studio", done: 0, total: 0 };
let state = initial;
const listeners = new Set<() => void>();

function set(next: LoadState) {
  state = next;
  emit(listeners);
}

export async function load(steps: LoadStep[]): Promise<void> {
  const finished = steps.map(() => false);
  const update = () => {
    const pending = finished.indexOf(false);
    set({
      label: steps.at(pending)?.[0] ?? initial.label,
      done: finished.filter(Boolean).length,
      total: steps.length,
    });
  };
  update();
  await Promise.all(
    steps.map(async ([, run], i) => {
      try {
        await run();
      } finally {
        finished[i] = true;
        update();
      }
    }),
  );
  if (import.meta.env.DEV && loadsForever()) {
    set({ ...state, held: true });
    await new Promise<void>((resolve) => (release = resolve));
    set({ ...state, held: false });
  }
}

// Dev only, from Sprocket Devtools: the next load runs its steps, then holds the loading screen.
const FOREVER_KEY = "sprocket-devtools-load-forever";
const foreverListeners = new Set<() => void>();
let release: (() => void) | null = null;

export function loadsForever(): boolean {
  return typeof localStorage !== "undefined" && localStorage.getItem(FOREVER_KEY) === "on";
}

export function setLoadsForever(on: boolean) {
  if (on) localStorage.setItem(FOREVER_KEY, "on");
  else {
    localStorage.removeItem(FOREVER_KEY);
    release?.();
    release = null;
  }
  emit(foreverListeners);
}

export function useLoadsForever(): boolean {
  return useSyncExternalStore(
    (listener) => {
      foreverListeners.add(listener);
      return () => foreverListeners.delete(listener);
    },
    loadsForever,
    () => false,
  );
}

export function useLoadState(): LoadState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => initial,
  );
}

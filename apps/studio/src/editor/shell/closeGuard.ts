import { useSyncExternalStore } from "react";
import { createRequest } from "../../extensions/requests.ts";

/** A tab that can hold changes its close would lose: a script not saved, a transition not applied. */
export interface CloseGuard {
  /** What the dialog names, like "Player.ts". */
  name: string;
  unsaved: () => boolean;
  /** Keeps the changes; false when that didn't happen (a canceled file picker). */
  save: () => boolean | Promise<boolean>;
  discard: () => void;
  /** The button that keeps them: "Save" unless the tab says otherwise ("Apply"). */
  saveLabel?: string;
}

const guards = new Map<string, CloseGuard>();
const listeners = new Set<() => void>();

/** A guard calls this when what `unsaved` says may have changed, so its tab's dot follows. */
export function guardsChanged() {
  for (const listener of listeners) listener();
}

export function useGuardUnsaved(panelId: string) {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => guards.get(panelId)?.unsaved() ?? false,
  );
}

export function registerCloseGuard(panelId: string, guard: CloseGuard) {
  guards.set(panelId, guard);
  guardsChanged();
  return () => {
    if (guards.get(panelId) === guard) guards.delete(panelId);
    guardsChanged();
  };
}

export interface CloseRequest {
  guard: CloseGuard;
  close: () => void;
}

/** The tab the unsaved-changes dialog is asking about, if any. */
export const closeRequest = createRequest<CloseRequest | null>(null);
const waiting: CloseRequest[] = [];

/** Closes now, or after asking when the tab has changes; Close Others asks once per tab. */
export function guardedClose(panelId: string, close: () => void) {
  const guard = guards.get(panelId);
  if (!guard?.unsaved()) return close();
  const request = { guard, close };
  if (closeRequest.get()) waiting.push(request);
  else closeRequest.set(request);
}

/** Ends the current question; `go` closes the tab, otherwise the rest of a Close Others stops too. */
export function settleClose(go: boolean) {
  const current = closeRequest.get();
  if (go) current?.close();
  else waiting.length = 0;
  let next = waiting.shift();
  while (next && !next.guard.unsaved()) {
    next.close();
    next = waiting.shift();
  }
  closeRequest.set(next ?? null);
}

/** Asks about each tab with changes in turn, then runs `then`; Cancel on any of them stops there. */
export function confirmUnsavedTabs(then: () => void) {
  const pending = [...guards.values()].filter((g) => g.unsaved());
  if (!pending.length) return then();
  const [first, ...rest] = pending.map((guard, i) => ({
    guard,
    close: i === pending.length - 1 ? then : () => {},
  }));
  waiting.push(...rest);
  closeRequest.set(first!);
}

/** A tab with changes that leaving the page would lose. */
export const unsavedTab = () => [...guards.values()].find((g) => g.unsaved());

/** A tab whose changes live only in the page; a script tab's are in the stored project. */
export const unstoredTab = () =>
  [...guards].find(([id, g]) => !id.startsWith("script:") && g.unsaved())?.[1];

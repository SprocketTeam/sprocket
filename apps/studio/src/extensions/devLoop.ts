import { createLocalStorage } from "@ui-sdk/core";
import { useSyncExternalStore } from "react";
import { notify } from "../editor/shell/notifications.ts";
import { emit } from "../listeners.ts";
import { record } from "./activity.ts";
import {
  cancelInstall,
  catalogEntry,
  extensionsReady,
  reload,
  type PendingInstall,
} from "./installed.ts";
import { installRequest } from "./requests.ts";

// Someone writing an extension sees each save at once. Other sites are only asked now and then.
const LOCAL_EVERY = 1500;
const EVERY = 10 * 60 * 1000;

const saved = createLocalStorage("sprocket:extensions-auto-update");

function load(): string[] {
  try {
    const ids: unknown = JSON.parse(saved.get() ?? "[]");
    return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

const watched = new Set<string>(typeof window === "undefined" ? [] : load());
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
let busy = false;
const lastError = new Map<string, string>();
const lastAsked = new Map<string, number>();
/** The version of each one that has been shown for review. */
const shown = new Map<string, string>();

export function isLocal(url: string) {
  try {
    const { hostname } = new URL(url, location.href);
    return ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
  } catch {
    return false;
  }
}

function review(id: string, pending: PendingInstall) {
  shown.set(id, pending.source.sha256 ?? "");
  if (isLocal(pending.source.url)) return installRequest.set(pending);
  // It downloads again when they look, which may be much later.
  cancelInstall(pending);
  const { name, version } = pending.extension;
  notify({
    title: `${name} ${version} asks for more than you allowed`,
    detail: "Review what it asks for to update it.",
    actions: [{ label: "Review", run: () => void reloadNow(id) }],
  });
}

async function poll() {
  if (busy || document.hidden || installRequest.get()) return;
  busy = true;
  try {
    for (const id of watched) {
      const url = catalogEntry(id)?.source?.url;
      if (!url) {
        setWatching(id, false);
        continue;
      }
      const now = Date.now();
      if (!isLocal(url) && now - (lastAsked.get(id) ?? 0) < EVERY) continue;
      lastAsked.set(id, now);
      try {
        const result = await reload(id, shown.get(id));
        lastError.delete(id);
        if (result.kind === "review") review(id, result.pending);
        // The rest wait until this one is answered.
        if (installRequest.get()) return;
      } catch (error) {
        const message = error instanceof Error ? error.message : "It couldn't be updated.";
        if (lastError.get(id) !== message)
          record(id, { action: `Couldn't update: ${message}`, outcome: "info" });
        lastError.set(id, message);
      }
    }
  } finally {
    busy = false;
  }
}

function schedule() {
  if (watched.size && !timer) timer = setInterval(() => void poll(), LOCAL_EVERY);
  if (!watched.size && timer) {
    clearInterval(timer);
    timer = undefined;
  }
}

export function setWatching(id: string, on: boolean) {
  if (watched.has(id) === on) return;
  if (on) watched.add(id);
  else {
    watched.delete(id);
    lastError.delete(id);
    lastAsked.delete(id);
    shown.delete(id);
  }
  saved.set(JSON.stringify([...watched]));
  record(id, {
    action: on ? "You turned on Auto-Update" : "You turned off Auto-Update",
    outcome: "info",
  });
  schedule();
  emit(listeners);
}

export const isWatching = (id: string) => watched.has(id);

export function useWatching(id: string) {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => watched.has(id),
    () => false,
  );
}

/** Updates once by hand. One that asks for more opens the review. */
export async function reloadNow(id: string) {
  const result = await reload(id);
  if (result.kind === "review") installRequest.set(result.pending);
}

if (watched.size) void extensionsReady().then(schedule);

import.meta.hot?.dispose(() => clearInterval(timer));

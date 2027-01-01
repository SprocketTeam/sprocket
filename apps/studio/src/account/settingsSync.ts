import { useSyncExternalStore } from "react";
import {
  changedInAnotherTab,
  getSetting,
  getSettings,
  onSettingsChange,
  setSettings,
} from "../settings.ts";
import {
  getKeybindings,
  onKeybindingsChange,
  reboundInAnotherTab,
  setKeybindings,
} from "../settings/keybindings.ts";
import {
  changedSettings,
  checkKeybindings,
  DEFAULTS,
  pickSettings,
  SETTING_IDS,
  type SettingId,
  type SettingValues,
} from "../settings/schema.ts";
import { isRecord } from "../isRecord.ts";
import { emit } from "../listeners.ts";
import { getAccount, onAccountChange, refreshAccount } from "./client.ts";
import { accountServer, authHeaders } from "./desktopAccount.ts";

// Settings and keyboard shortcuts follow the signed-in account. The last change wins.

export type SyncStatus = "off" | "syncing" | "synced" | "offline" | "error";

export interface SyncState {
  status: SyncStatus;
  /** When this device last finished a sync. */
  at?: number;
  error?: string;
}

// Each device decides these for itself.
const LOCAL_ONLY = new Set<SettingId>(["account.syncSettings", "extensions.allowOutside"]);
const SYNCED = SETTING_IDS.filter((id) => !LOCAL_ONLY.has(id));

const META_KEY = "sprocket:settings-sync";
const DELAY_MS = 1500;
const PULL_GAP_MS = 60 * 1000;

interface Meta {
  user?: string;
  /** The server's time for what this device has. */
  at?: number;
  /** Changed here since then. */
  dirty?: boolean;
  syncedAt?: number;
}

function readMeta(): Meta {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(META_KEY) ?? "null");
    return isRecord(raw) ? (raw as Meta) : {};
  } catch {
    return {};
  }
}

function writeMeta(meta: Meta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // Out of space: the next sync sends everything again.
  }
}

const listeners = new Set<() => void>();
let state: SyncState = { status: "off" };

function setState(next: SyncState) {
  state = next;
  emit(listeners);
}

export const getSyncState = () => state;

export function useSyncState(): SyncState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => state,
  );
}

function payload() {
  const changed = changedSettings(getSettings());
  const settings = Object.fromEntries(
    SYNCED.filter((id) => id in changed).map((id) => [id, changed[id]]),
  );
  return { settings, keybindings: getKeybindings() };
}

let applying = false;

function apply(data: unknown) {
  if (!isRecord(data)) return;
  const incoming = pickSettings(data.settings, SYNCED);
  const next = Object.fromEntries(
    SYNCED.map((id) => [id, id in incoming ? incoming[id] : DEFAULTS[id]]),
  ) as Partial<SettingValues>;
  applying = true;
  try {
    setSettings(next);
    setKeybindings(checkKeybindings(data.keybindings) ?? {});
  } finally {
    applying = false;
  }
}

const userId = () => getAccount()?.user?.id;
const enabled = () => getSetting("account.syncSettings") && Boolean(userId());

async function request(method: "GET" | "POST", body?: string) {
  const url = `${accountServer()}/api/account/settings`;
  const headers = await authHeaders();
  const response =
    method === "GET"
      ? await fetch(url, { credentials: "same-origin", headers })
      : await fetch(url, {
          method: "POST",
          credentials: "same-origin",
          headers: { ...headers, "content-type": "application/json" },
          body,
        });
  const json = (await response.json().catch(() => ({}))) as {
    error?: string;
    updatedAt?: number | null;
    data?: unknown;
  };
  if (!response.ok) throw new SyncError(json.error ?? "Couldn't sync settings.", response.status);
  return json;
}

class SyncError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

let running: Promise<void> | undefined;
let again = false;
let lastPull = 0;
let changes = 0;

/** Brings down newer settings or sends this device's changes, whichever is newer. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = run().finally(() => {
    running = undefined;
    if (again) {
      again = false;
      void syncNow();
    }
  });
  return running;
}

async function run() {
  const user = userId();
  if (!getSetting("account.syncSettings") || !user) {
    setState({ status: "off" });
    return;
  }
  const meta = readMeta();
  const mine = meta.user === user ? meta : { user };
  const at = mine.syncedAt ?? state.at;
  if (!navigator.onLine) {
    setState({ status: "offline", at });
    return;
  }
  setState({ status: "syncing", at });
  lastPull = Date.now();
  const before = changes;
  try {
    const remote = await request("GET");
    const remoteAt = typeof remote.updatedAt === "number" ? remote.updatedAt : undefined;
    let serverAt = mine.at;
    if (remoteAt && remoteAt > (mine.at ?? 0) && !mine.dirty) {
      apply(remote.data);
      serverAt = remoteAt;
    } else if (mine.dirty || !remoteAt) {
      const sent = await request("POST", JSON.stringify(payload()));
      serverAt = sent.updatedAt ?? Date.now();
    }
    if (userId() !== user) return;
    const syncedAt = Date.now();
    // A change made while this ran stays dirty for the next run.
    writeMeta({ user, at: serverAt, dirty: changes !== before, syncedAt });
    setState({ status: "synced", at: syncedAt });
  } catch (error) {
    if (error instanceof SyncError && error.status === 401) setState({ status: "off" });
    else if (!navigator.onLine) setState({ status: "offline", at });
    else
      setState({
        status: "error",
        at,
        error: error instanceof Error ? error.message : "Couldn't sync settings.",
      });
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;

function changedHere() {
  // The tab that made a change uploads it.
  if (applying || !userId() || changedInAnotherTab() || reboundInAnotherTab()) return;
  changes++;
  writeMeta({ ...readMeta(), user: userId(), dirty: true });
  if (!enabled()) return;
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), DELAY_MS);
}

function pullIfStale() {
  if (enabled() && Date.now() - lastPull > PULL_GAP_MS) void syncNow();
}

let wasOn = getSetting("account.syncSettings");
function onSettings() {
  const on = getSetting("account.syncSettings");
  if (on !== wasOn) {
    wasOn = on;
    void syncNow();
    return;
  }
  changedHere();
}

let lastUser: string | undefined;
function onAccount() {
  const user = userId();
  if (user === lastUser) return;
  lastUser = user;
  void syncNow();
}

/** Starts syncing; returns a stop function. */
export function startSettingsSync(): () => void {
  const stops = [
    onSettingsChange(onSettings),
    onKeybindingsChange(changedHere),
    onAccountChange(onAccount),
  ];
  const onVisible = () => document.visibilityState === "visible" && pullIfStale();
  const onOnline = () => void syncNow();
  const onOffline = () => state.status !== "off" && setState({ status: "offline", at: state.at });
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
  if (getAccount() === undefined) void refreshAccount();
  else onAccount();
  return () => {
    for (const stop of stops) stop();
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
  };
}

const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dateTime = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function when(at: number) {
  return new Date(at).toDateString() === new Date().toDateString()
    ? time.format(at)
    : dateTime.format(at);
}

/** What the account menu and Settings say about sync. */
export function describeSync(sync: SyncState, signedIn: boolean): string {
  if (!signedIn) return "Sign in to sync settings";
  const last = sync.at ? `, last synced ${when(sync.at)}` : "";
  switch (sync.status) {
    case "off":
      return "Settings sync is off";
    case "syncing":
      return "Syncing settings…";
    case "synced":
      return `Settings synced ${when(sync.at ?? Date.now())}`;
    case "offline":
      return `Offline${last}`;
    case "error":
      return `Couldn't sync settings${last}`;
  }
}

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

/** "just now", "2 minutes ago", "yesterday". */
export function syncedAgo(at: number, now = Date.now()): string {
  const gap = Math.max(0, now - at);
  for (const [unit, ms] of UNITS)
    if (gap >= ms) return relative.format(-Math.floor(gap / ms), unit);
  return "just now";
}

/** Settings' line under Sync Settings. */
export function describeSyncAgo(sync: SyncState, signedIn: boolean, now = Date.now()): string {
  if (!signedIn) return "Sign in to sync settings";
  const last = sync.at ? `Last synced ${syncedAgo(sync.at, now)}` : "";
  switch (sync.status) {
    case "off":
      return last || "Not synced yet";
    case "syncing":
      return "Syncing…";
    case "synced":
      return `Last synced ${syncedAgo(sync.at ?? now, now)}`;
    case "offline":
      return last ? `Offline. ${last}` : "Offline";
    case "error":
      return last ? `Couldn't sync. ${last}` : "Couldn't sync";
  }
}

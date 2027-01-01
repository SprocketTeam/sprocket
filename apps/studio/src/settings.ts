import { createLocalStorage } from "@ui-sdk/core";
import { useSyncExternalStore } from "react";
import {
  changedSettings,
  DEFAULTS,
  isProjectSetting,
  pickSettings,
  PROJECT_SETTING_IDS,
  readStored,
  STORED_VERSION,
  type ProjectSettingId,
  type SettingId,
  type SettingValues,
} from "./settings/schema.ts";
import { emit } from "./listeners.ts";
import { applyLocks, LOCKS, type Lock, type LockEnv } from "./settings/locks.ts";
import { onSystemScheme, systemIsDark } from "./preferences.ts";
import { isDesktop } from "./desktop/platform.ts";

export type { SettingId, SettingValues } from "./settings/schema.ts";

const saved = createLocalStorage("sprocket:settings");

type Values = SettingValues;

const listeners = new Set<() => void>();

function load(): Values {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw = saved.get();
    const parsed: unknown = raw ? JSON.parse(raw) : undefined;
    const stored = readStored(parsed);
    if (!raw || (parsed as { version?: unknown }).version !== stored.version) {
      saved.set(JSON.stringify(stored));
    }
    return { ...DEFAULTS, ...stored.values };
  } catch {
    return DEFAULTS;
  }
}

let values = load();
// A workspace's settings, laid over yours while it's open and never saved (ADR 0045).
let overrides: Partial<Values> = {};
const lockEnv = (): LockEnv => ({ systemDark: systemIsDark() });
// What the open project sets, over both of those. Kept in the project (`settings/projectSettings.ts`).
let projectValues: Partial<Values> = {};
let saveProjectValues: ((next: Partial<Values>) => void) | undefined;
const layered = (): Values => ({ ...values, ...overrides, ...projectValues });
let effective = applyLocks(values, lockEnv());

// Auto's mode can change what's locked.
function relock() {
  effective = applyLocks(layered(), lockEnv());
  emit(listeners);
}

let fromElsewhere = false;
/** Whether the change being heard is one another tab saved. */
export const changedInAnotherTab = () => fromElsewhere;

if (typeof window !== "undefined") {
  const stops = [
    onSystemScheme(relock),
    saved.subscribe((raw) => {
      if (raw === stored()) return;
      values = load();
      fromElsewhere = true;
      relock();
      fromElsewhere = false;
    }),
  ];
  import.meta.hot?.dispose(() => stops.forEach((stop) => stop()));
}

export function getSettings(): Values {
  return values;
}

/** Settings the open workspace lays over yours; unknown ids and wrongly typed values are left out. */
export function setSettingOverrides(next: Record<string, unknown>) {
  const kept: Partial<Values> = {};
  for (const [id, value] of Object.entries(next))
    if (Object.hasOwn(DEFAULTS, id) && typeof value === typeof DEFAULTS[id as SettingId])
      Object.assign(kept, { [id]: value });
  if (JSON.stringify(kept) === JSON.stringify(overrides)) return;
  overrides = kept;
  effective = applyLocks(layered(), lockEnv());
  emit(listeners);
}

/** What a project sets. Only settings on the allowlist, with values that fit, get through. */
export function setProjectValues(raw: unknown) {
  const kept = pickSettings(raw, PROJECT_SETTING_IDS);
  if (JSON.stringify(kept) === JSON.stringify(projectValues)) return;
  projectValues = kept;
  relock();
}

export const onSaveProjectValues = (save: typeof saveProjectValues) => {
  saveProjectValues = save;
};

export const getProjectValues = () => projectValues;

export const useProjectValues = () =>
  useSyncExternalStore(onSettingsChange, getProjectValues, () => projectValues);

/** Sets one for the open project, or gives it back to each person's own setting. */
export function setForProject<K extends ProjectSettingId>(id: K, value: Values[K] | undefined) {
  const { [id]: _, ...rest } = projectValues;
  saveProjectValues?.(value === undefined ? rest : { ...rest, [id]: value });
}

export const clearProjectValues = () => saveProjectValues?.({});

/** Whether the open workspace sets this one, so changing yours won't show until you leave it. */
export function settingOverridden(id: SettingId) {
  return Object.hasOwn(overrides, id);
}

export function setSettings(patch: Partial<Values>) {
  const next = { ...values, ...patch };
  if ((Object.keys(patch) as SettingId[]).every((id) => next[id] === values[id])) return;
  values = next;
  effective = applyLocks(layered(), lockEnv());
  save();
}

const stored = () => JSON.stringify({ version: STORED_VERSION, values: changedSettings(values) });

function save() {
  if (!saved.set(stored()) && typeof window !== "undefined")
    console.warn("Failed to save settings to browser storage");
  emit(listeners);
}

export function getSetting<K extends SettingId>(id: K): Values[K] {
  return effective[id];
}

/** What another setting forces this one to, while it does. */
export function settingLock<K extends SettingId>(id: K): Lock<Values[K]> | undefined {
  return (LOCKS[id] as ((v: Values, env: LockEnv) => Lock<Values[K]> | undefined) | undefined)?.(
    layered(),
    lockEnv(),
  );
}

/** The value without locks: what a mode that isn't on screen uses. */
export function ownSetting<K extends SettingId>(id: K): Values[K] {
  return layered()[id];
}

export function useOwnSetting<K extends SettingId>(id: K): Values[K] {
  return useSyncExternalStore(
    onSettingsChange,
    () => ownSetting(id),
    () => DEFAULTS[id],
  );
}

export function useSettingLock<K extends SettingId>(id: K): Lock<Values[K]> | undefined {
  const why = useSyncExternalStore(
    onSettingsChange,
    () => settingLock(id)?.why,
    () => undefined,
  );
  return why === undefined ? undefined : settingLock(id);
}

export function settingDefault<K extends SettingId>(id: K): Values[K] {
  return DEFAULTS[id];
}

/** Changes a setting where it's set now: in the project, if that has it, or else in yours. */
export function setSetting<K extends SettingId>(id: K, value: Values[K]) {
  if (isProjectSetting(id) && Object.hasOwn(projectValues, id))
    return setForProject(id, value as never);
  setSettings({ [id]: value } as Partial<Values>);
}

export function onSettingsChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useSetting<K extends SettingId>(id: K): Values[K] {
  return useSyncExternalStore(
    onSettingsChange,
    () => effective[id],
    () => DEFAULTS[id],
  );
}

// The desktop app zooms its webview; in a browser, the browser's own zoom does this.
let appliedZoom = "100";
function applyZoom() {
  const zoom = effective["appearance.uiScale"];
  if (zoom === appliedZoom) return;
  appliedZoom = zoom;
  void import("@tauri-apps/api/core").then(({ invoke }) =>
    invoke("set_interface_zoom", { zoom: Number(zoom) / 100 }),
  );
}

if (typeof window !== "undefined" && isDesktop()) {
  applyZoom();
  onSettingsChange(applyZoom);
}

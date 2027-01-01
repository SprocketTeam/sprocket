import type { StorageHost, Value } from "@sprocket/lang";
import { emit } from "../../listeners.ts";
import { store } from "../../project/store.ts";
import { keptChanged, kindOfKey } from "../../extensions/variables.ts";
import { movedSavedKeys } from "../../project/savedKeys.ts";

// Each project's saved data is its own localStorage, as if it were its own site: the keys under
// this prefix are the keys its TypeScript prints.
const prefixOf = (workspace: string) => `sprocket:data:${workspace}:`;

let exported: string | null = null;

/** An exported page keeps its data under the project it was exported from, so two exported
 * pages on one origin (every file:// page, in Chrome) stay apart and a re-export keeps the data. */
export function setExportedNamespace(workspace: string) {
  exported = workspace;
}

const listeners = new Set<() => void>();

/** Called whenever a project's saved data changes, from a script or from Saved Data. */
export function onSavedDataChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const openData = () => exported ?? store.state.workspace;

// What keeps a kind of variable hears when one changes: an extension, or an exported page's sign-in.
function noteKept(workspace: string, key: string) {
  if (workspace === openData()) keptChanged(key);
}

/** The open project's variables of one kind an extension keeps: JSON text by key. */
export function readKept(kind: string): Record<string, string> {
  const prefix = prefixOf(openData());
  const values: Record<string, string> = {};
  for (const full of Object.keys(localStorage)) {
    if (!full.startsWith(prefix)) continue;
    const key = full.slice(prefix.length);
    if (kindOfKey(key) === kind) values[key] = localStorage.getItem(full) ?? "null";
  }
  return values;
}

/** The extension's own changes to them, so they aren't sent back to it. */
export function writeKept(values: Record<string, string | null>) {
  const prefix = prefixOf(openData());
  for (const [key, value] of Object.entries(values))
    if (value === null) localStorage.removeItem(prefix + key);
    else localStorage.setItem(prefix + key, value);
  emit(listeners);
}

export function projectStorage(): StorageHost {
  const prefix = prefixOf(openData());
  return {
    get: (key) => {
      const raw = localStorage.getItem(prefix + key);
      return raw === null ? undefined : (JSON.parse(raw) as Value);
    },
    set: (key, value) => {
      localStorage.setItem(prefix + key, JSON.stringify(value ?? null));
      noteKept(openData(), key);
      emit(listeners);
    },
    delete: (key) => {
      localStorage.removeItem(prefix + key);
      noteKept(openData(), key);
      emit(listeners);
    },
    keys: (start) =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith(prefix + start))
        .map((k) => k.slice(prefix.length)),
  };
}

export interface SavedEntry {
  /** The store's name: the part of the key before the first `:`. */
  store: string;
  key: string;
  /** The value as saved: JSON. */
  raw: string;
}

/** Everything a project's Storage blocks have saved, by store then key. */
export function savedData(workspace: string): SavedEntry[] {
  const prefix = prefixOf(workspace);
  const out: SavedEntry[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const full = localStorage.key(i);
    if (!full?.startsWith(prefix)) continue;
    const rest = full.slice(prefix.length);
    const colon = rest.indexOf(":");
    out.push({
      store: colon < 0 ? "" : rest.slice(0, colon),
      key: colon < 0 ? rest : rest.slice(colon + 1),
      raw: localStorage.getItem(full) ?? "null",
    });
  }
  return out.sort((a, b) => a.store.localeCompare(b.store) || a.key.localeCompare(b.key));
}

/** A renamed store keeps its data: copied, not moved, so undoing the rename finds it too. */
export function copySaved(workspace: string, from: string, to: string) {
  const prefix = prefixOf(workspace);
  const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!);
  for (const full of keys) {
    if (!full.startsWith(`${prefix}${from}:`)) continue;
    const target = `${prefix}${to}:${full.slice(`${prefix}${from}:`.length)}`;
    if (localStorage.getItem(target) === null)
      localStorage.setItem(target, localStorage.getItem(full)!);
  }
  emit(listeners);
}

/** Copies saved values to new keys that are still empty, as `copySaved` does for stores. */
export function copySavedKeys(workspace: string, moves: [string, string][]) {
  const prefix = prefixOf(workspace);
  let changed = false;
  for (const [from, to] of moves) {
    const value = localStorage.getItem(prefix + from);
    if (value === null || localStorage.getItem(prefix + to) !== null) continue;
    localStorage.setItem(prefix + to, value);
    noteKept(workspace, to);
    changed = true;
  }
  if (changed) emit(listeners);
}

// A saved variable renamed, or its script renamed, keeps its value however the rename was made
// (dialog, text view, Replace, Assets).
let last = { workspace: store.state.workspace, project: store.state.project };
store.subscribe(() => {
  const { workspace, project } = store.state;
  if (project === last.project) return;
  if (workspace === last.workspace) copySavedKeys(workspace, movedSavedKeys(last.project, project));
  last = { workspace, project };
});

/** Deletes one key, a whole store (no `key`), or everything (no `store` either). */
export function clearSaved(workspace: string, storeName?: string, key?: string) {
  const prefix = prefixOf(workspace);
  const target =
    storeName === undefined ? prefix : key === undefined ? `${prefix}${storeName}:` : null;
  const doomed = target
    ? Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter((k) =>
        k.startsWith(target),
      )
    : [`${prefix}${storeName}:${key}`];
  for (const k of doomed) {
    localStorage.removeItem(k);
    noteKept(workspace, k.slice(prefix.length));
  }
  emit(listeners);
}

/** Saves a value from the Debugger, as a script would. */
export function writeSaved(workspace: string, storeName: string, key: string, value: Value) {
  localStorage.setItem(`${prefixOf(workspace)}${storeName}:${key}`, JSON.stringify(value ?? null));
  noteKept(workspace, `${storeName}:${key}`);
  emit(listeners);
}

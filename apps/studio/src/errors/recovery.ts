import type { Project } from "../project/model.ts";

export interface Snapshot {
  workspace: string;
  project: Project;
  time: number;
  reason: string;
}

export type SnapshotPlace = "indexeddb" | "localstorage" | "memory";

export interface SnapshotBackend {
  place: SnapshotPlace;
  write(snapshot: Snapshot): Promise<void>;
  read(workspace: string): Promise<Snapshot | undefined>;
  remove(workspace: string): Promise<void>;
}

const DB = "sprocket-recovery";
const STORE = "snapshots";
export const recoveryKey = (workspace: string) => `sprocket:recovery:${workspace}`;

function request<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("No IndexedDB"));
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => {
        db.close();
        resolve(req.result);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        reject(tx.error ?? req.error);
      };
    };
  });
}

export const indexedDbBackend: SnapshotBackend = {
  place: "indexeddb",
  write: async (s) => {
    await request("readwrite", (store) => store.put(s, s.workspace));
  },
  read: (workspace) =>
    request("readonly", (store) => store.get(workspace) as IDBRequest<Snapshot | undefined>),
  remove: async (workspace) => {
    await request("readwrite", (store) => store.delete(workspace));
  },
};

export const localStorageBackend: SnapshotBackend = {
  place: "localstorage",
  write: async (s) => localStorage.setItem(recoveryKey(s.workspace), JSON.stringify(s)),
  read: async (workspace) => {
    const raw = localStorage.getItem(recoveryKey(workspace));
    return raw ? (JSON.parse(raw) as Snapshot) : undefined;
  },
  remove: async (workspace) => localStorage.removeItem(recoveryKey(workspace)),
};

const memory = new Map<string, Snapshot>();

export const memoryBackend: SnapshotBackend = {
  place: "memory",
  write: async (s) => void memory.set(s.workspace, s),
  read: async (workspace) => memory.get(workspace),
  remove: async (workspace) => void memory.delete(workspace),
};

export const BACKENDS = [indexedDbBackend, localStorageBackend, memoryBackend];

export function snapshotInMemory(workspace?: string): Snapshot | undefined {
  if (workspace !== undefined) return memory.get(workspace);
  return [...memory.values()].sort((a, b) => b.time - a.time)[0];
}

/** A copy always stays in memory too, so this session can still offer it as a download. */
export async function keepSnapshot(
  snapshot: Snapshot,
  backends: readonly SnapshotBackend[] = BACKENDS,
): Promise<SnapshotPlace> {
  memory.set(snapshot.workspace, snapshot);
  for (const backend of backends) {
    try {
      await backend.write(snapshot);
      return backend.place;
    } catch {}
  }
  return "memory";
}

export async function findSnapshot(
  workspace: string,
  backends: readonly SnapshotBackend[] = BACKENDS,
): Promise<Snapshot | undefined> {
  const found = await Promise.all(backends.map((b) => b.read(workspace).catch(() => undefined)));
  return found
    .filter((s): s is Snapshot => !!s && typeof s.time === "number" && !!s.project)
    .sort((a, b) => b.time - a.time)[0];
}

export async function clearSnapshot(
  workspace: string,
  backends: readonly SnapshotBackend[] = BACKENDS,
) {
  memory.delete(workspace);
  await Promise.all(backends.map((b) => b.remove(workspace).catch(() => {})));
}

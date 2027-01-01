import { createRequest } from "../../extensions/requests.ts";
import { clearSnapshot, findSnapshot, type Snapshot } from "../../errors/recovery.ts";
import { findEntry } from "../../project/files.ts";
import { migrateProject } from "../../project/migrate.ts";
import { store } from "../../project/store.ts";
import { openTimelineDiff } from "../shell/dock/dock.ts";

export const recoveryOffer = createRequest<Snapshot | null>(null);
export const recoveryDialog = createRequest(false);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export async function checkRecovery() {
  const workspace = store.state.workspace;
  if (!workspace) return;
  const snapshot = await findSnapshot(workspace).catch(() => undefined);
  if (!snapshot || store.state.workspace !== workspace) return;
  const savedAt = findEntry(workspace)?.modified ?? 0;
  const project = migrateProject(snapshot.project);
  if (snapshot.time <= savedAt || same(project, store.state.project)) {
    void clearSnapshot(workspace);
    return;
  }
  recoveryOffer.set({ ...snapshot, project });
  recoveryDialog.set(true);
}

export function restoreRecovery() {
  const snapshot = recoveryOffer.get();
  if (!snapshot || snapshot.workspace !== store.state.workspace) return;
  store.loadFromFile(snapshot.project, "Restored unsaved work");
  store.flushSave();
  void clearSnapshot(snapshot.workspace);
  recoveryOffer.set(null);
  recoveryDialog.set(false);
}

export function discardRecovery() {
  const snapshot = recoveryOffer.get();
  if (snapshot) void clearSnapshot(snapshot.workspace);
  recoveryOffer.set(null);
  recoveryDialog.set(false);
}

export function compareRecovery() {
  recoveryDialog.set(false);
  openTimelineDiff({ from: "recovery", to: "current" }, "Unsaved work ↔ Current");
}

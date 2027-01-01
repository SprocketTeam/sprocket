import { useSyncExternalStore } from "react";
import {
  currentProjectId,
  download,
  fileNameFor,
  loadProject,
  projectFile,
  toFile,
} from "../project/files.ts";
import type { Project } from "../project/model.ts";
import { isLessonWorkspace } from "../project/lessonWorkspace.ts";
import { notify } from "../editor/shell/notifications.ts";
import {
  clearSnapshot,
  keepSnapshot,
  snapshotInMemory,
  type SnapshotBackend,
  type SnapshotPlace,
} from "./recovery.ts";
import { emit } from "../listeners.ts";

export type SaveResult = { ok: true; at: number | null } | { ok: false; error: unknown };

export interface WorkSource {
  workspace(): string;
  project(): Project;
  secure(): SaveResult;
  names(): string[];
}

export type Protection =
  | { state: "idle" }
  | { state: "none" }
  | { state: "saved"; at: number | null }
  | { state: "backing-up" }
  | { state: "backed-up"; at: number; place: SnapshotPlace };

let source: WorkSource | null = null;
let status: Protection = { state: "idle" };
const listeners = new Set<() => void>();
const snapshotted = new Set<string>();
let backends: readonly SnapshotBackend[] | undefined;

function setStatus(next: Protection) {
  status = next;
  emit(listeners);
}

export function registerWork(next: WorkSource | null) {
  source = next;
}

export function setSnapshotBackends(next: readonly SnapshotBackend[] | undefined) {
  backends = next;
}

export const protection = () => status;

export function useProtection() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
    () => status,
  );
}

export function reportNames() {
  try {
    return source?.workspace() ? source.names() : [];
  } catch {
    return [];
  }
}

function snapshot(workspace: string, project: Project, reason: string) {
  const time = Date.now();
  setStatus({ state: "backing-up" });
  snapshotted.add(workspace);
  return keepSnapshot({ workspace, project, time, reason }, backends).then((place) => {
    setStatus({ state: "backed-up", at: time, place });
    return place;
  });
}

export function protectWork(reason: string): Protection {
  const workspace = source?.workspace();
  if (!source || !workspace) {
    setStatus({ state: "none" });
    return status;
  }
  let result: SaveResult;
  try {
    result = source.secure();
  } catch (error) {
    result = { ok: false, error };
  }
  if (result.ok) {
    setStatus({ state: "saved", at: result.at });
    return status;
  }
  void snapshot(workspace, source.project(), reason);
  return status;
}

let warnedAt = 0;

export function saveFailed(workspace: string, project: Project, error: unknown) {
  void snapshot(workspace, project, "Save failed").then((place) => {
    // Once a minute at most: a full storage fails every save.
    if (Date.now() - warnedAt < 60_000) return;
    warnedAt = Date.now();
    notify({
      title: "Couldn't save in this browser",
      detail:
        place === "memory"
          ? "Download your project to keep it."
          : "A backup copy was kept. Download your project to be safe.",
      kind: "error",
      actions: [{ label: "Download project", run: downloadProject }],
    });
    console.error(error);
  });
}

export function saveSucceeded(workspace: string) {
  if (!snapshotted.delete(workspace)) return;
  void clearSnapshot(workspace, backends);
}

/** A lesson's project, which has no file of its own (ADR 0118). */
export function projectInAccount() {
  try {
    return isLessonWorkspace(source?.workspace() ?? "");
  } catch {
    return false;
  }
}

export function projectForDownload(): Project | undefined {
  try {
    if (source?.workspace()) return source.project();
  } catch {}
  const kept = snapshotInMemory();
  if (kept) return kept.project;
  try {
    return loadProject(currentProjectId());
  } catch {
    return undefined;
  }
}

export function downloadProject() {
  const project = projectForDownload();
  if (!project) return false;
  const name = fileNameFor(project.name || "Untitled");
  let workspace = "";
  try {
    workspace = source?.workspace() || currentProjectId();
  } catch {}
  // Without its images if they can't be read, rather than not at all.
  void projectFile(workspace, project)
    .catch(() => toFile(project))
    .then((bytes) => download(name, bytes));
  return true;
}

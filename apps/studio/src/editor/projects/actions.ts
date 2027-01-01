import {
  addProject,
  currentProjectId,
  duplicateProject,
  fileNameFor,
  findEntry,
  linkFile,
  openFromDisk,
  type OpenedFile,
  projectFile,
  projectKey,
  ProjectFileError,
  removeProject,
  saveToDisk,
  setCurrentProject,
  storeAssetFiles,
  updateEntry,
} from "../../project/files.ts";
import { uploadProject } from "../../cloud/publish.ts";
import { setTeamLink, type TeamLink } from "../../cloud/teamLink.ts";
import { leaveOnPurpose } from "./onPurpose.ts";
import { isDesktop } from "../../desktop/platform.ts";
import { getSetting, onSettingsChange } from "../../settings.ts";
import { AUTO_SAVE_MS } from "../../settings/schema.ts";
import { saveFile } from "../../ui/saveFile.ts";
import { deleteRepo } from "../../project/git/session.ts";
import { store } from "../../project/store.ts";
import { inLesson, saveLesson } from "../../course/lessonSave.ts";
import { projectWithSavedScript, recordSaved } from "../../project/savedScripts.ts";
import type { Project } from "../../project/model.ts";
import { settleEdits } from "../../project/pendingEdits.ts";
import { deviceSave, deviceSaveFor, type DeviceSave } from "../../project/saveStatus.ts";
import { isQuotaError } from "../../project/storageRoom.ts";
import { makeTemplateNow } from "../../project/templateFetch.ts";
import { notify, showError } from "../shell/notifications.ts";
import { stop, stopThen } from "../scene/runner.ts";
import { confirmUnsavedTabs } from "../shell/closeGuard.ts";
import { forgetProjectLayout, presentScene } from "../shell/dock/dock.ts";

let goToStudio: (() => void) | null = null;

export function setStudioNavigator(navigate: (() => void) | null) {
  goToStudio = navigate;
}

/** Leaves an extension's workspace for the studio's own project. */
export function leaveToStudio() {
  if (goToStudio) goToStudio();
  else leaveOnPurpose(() => location.assign("/"));
}

export function openStudioProject(id = currentProjectId()) {
  setCurrentProject(id);
  store.openWorkspace(id, () => ({
    ...makeTemplateNow(findEntry(id)?.template),
    name: store.state.project.name,
  }));
}

/** Stops the game and settles its changes, then asks about tabs with unsaved changes, before `then` leaves this project. */
export function leaveProject(then: () => void) {
  stopThen(() => confirmUnsavedTabs(then));
}

function enterProject(id: string) {
  stop();
  presentScene(id);
  setCurrentProject(id);
  if (store.state.owner !== null && goToStudio) goToStudio();
  else openStudioProject(id);
}

/** `then` runs once the project is open, and never if they choose to stay in this one. */
export function openProject(id: string, then?: () => void) {
  const enter = () => {
    enterProject(id);
    if (then) onceOpen(id, then);
  };
  if (id === store.state.workspace) enter();
  else leaveProject(enter);
}

// Leaving an extension's workspace goes to another page first, so the project opens a little later.
function onceOpen(id: string, then: () => void) {
  if (store.state.workspace === id) return then();
  const from = store.state.workspace;
  const unsubscribe = store.subscribe(() => {
    if (store.state.workspace === from) return;
    unsubscribe();
    if (store.state.workspace === id) then();
  });
}

/** Opens a project already made from `templateId` (`makeTemplate`), and saves it to `team`, if any. */
export function newProject(
  templateId: string,
  project: Project,
  name: string,
  team: TeamLink | null = null,
) {
  leaveProject(() => {
    store.flushSave();
    const made = { created: Date.now(), template: templateId };
    const id = addProject({ ...project, ...made, name: name.trim() || "Untitled" }, templateId);
    if (team) setTeamLink(id, team);
    enterProject(id);
    if (team) onceOpen(id, () => void uploadProject());
  });
}

export async function duplicate(id: string) {
  store.flushSave();
  const copy = await duplicateProject(id);
  if (copy) openProject(copy);
}

export function deleteProject(id: string) {
  const open = store.state.workspace === id;
  if (open) stop("keep");
  store.flushSave();
  removeProject(id);
  forgetProjectLayout(id);
  if (open) enterProject(currentProjectId());
  void deleteRepo(id);
}

export function renameProject(id: string, name: string) {
  if (store.state.workspace === id) store.renameProject(name);
  else {
    const raw = localStorage.getItem(projectKey(id));
    if (!raw) return;
    localStorage.setItem(projectKey(id), JSON.stringify({ ...JSON.parse(raw), name: name.trim() }));
    updateEntry(id, { name: name.trim() });
  }
}

function failed(title: string, error: unknown) {
  showError({
    title,
    detail: error instanceof ProjectFileError ? error.message : String(error),
  });
}

export const openFile = () => openProjectFile(openFromDisk());

/** Opens a project from a file: the one it's already open from, or as a new one. */
export async function openProjectFile(file: Promise<OpenedFile | undefined>) {
  try {
    const opened = await file;
    if (!opened) return;
    store.flushSave();
    if (opened.existing) {
      await storeAssetFiles(opened.existing, opened.project, opened.files);
      if (opened.history) store.putHistory(opened.existing, opened.history);
      // The file is the source of truth: it may have been changed outside Sprocket.
      if (store.state.workspace === opened.existing) {
        store.loadFromFile(opened.project, `Opened ${opened.name}`);
        store.flushSave();
      } else localStorage.setItem(projectKey(opened.existing), JSON.stringify(opened.project));
      updateEntry(opened.existing, { unsaved: false, moved: false });
      recordSaved(
        opened.existing,
        store.state.workspace === opened.existing ? store.state.project : opened.project,
      );
      openProject(opened.existing);
      return;
    }
    const name = opened.project.name || opened.name.replace(/\.[^.]+$/, "");
    const id = addProject({ ...opened.project, name }, undefined, opened.name);
    recordSaved(id, opened.project);
    await storeAssetFiles(id, opened.project, opened.files);
    if (opened.history) store.putHistory(id, opened.history);
    if (opened.handle) await linkFile(id, opened.handle);
    if (opened.path) updateEntry(id, { path: opened.path });
    openProject(id);
  } catch (error) {
    failed("Couldn't open the file", error);
  }
}

/** A copy of the project with its Timeline, so a teacher can see how it was made. */
export async function handIn() {
  try {
    store.flushSave();
    const { workspace, project } = store.state;
    const file = await saveFile({
      name: fileNameFor(project.name),
      contents: await projectFile(workspace, project, store.handInHistory()),
      mime: "application/zip",
      extension: "sprocket",
      kind: "Sprocket project",
    });
    if (file) notify({ title: `Saved ${file} with its Timeline`, kind: "success" });
  } catch (error) {
    failed("Couldn't turn in", error);
  }
}

const entryOf = () => findEntry(store.state.workspace);

/** Whether saving writes a file. Without the file picker, each write would be another download. */
const writesFile = () => {
  const entry = entryOf();
  return isDesktop() ? !!entry?.path : !!entry?.file && "showSaveFilePicker" in window;
};

class StorageError extends ProjectFileError {}

function storeInBrowser() {
  const stored = store.secure();
  if (stored.ok) return;
  throw new StorageError(
    isQuotaError(stored.error)
      ? "Sprocket's storage in this browser is full."
      : "This browser didn't store the project.",
  );
}

/** Runs a save with its status in the status bar. `work` gives false when the person canceled. */
async function saving(work: () => Promise<boolean> | boolean, { quiet = false } = {}) {
  const { workspace } = store.state;
  const before = deviceSaveFor(deviceSave.get(), workspace);
  const now = { status: "saving", workspace } as const;
  const settle = (next: DeviceSave) => {
    // A newer save shows its own status.
    if (deviceSave.get() === now) deviceSave.set(next);
  };
  deviceSave.set(now);
  try {
    settleEdits();
    // An upload needs the id, and making it afterwards would leave the file behind again.
    if (getSetting("cloud.upload") === "auto") store.projectId();
    const done = await work();
    settle(done || before.status !== "failed" ? { status: "idle" } : before);
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    settle({ status: "failed", workspace, error: text });
    // Storage says so itself, with a way to download the project.
    if (!quiet && !(error instanceof StorageError)) failed("Couldn't save", error);
  }
}

export function save({ as = false }: { as?: boolean } = {}) {
  if (inLesson()) return saveLessonNow();
  return saving(async () => {
    store.flushSave();
    const { workspace, project } = store.state;
    const file = await saveToDisk(workspace, project, { as });
    if (!file) return false;
    if (store.state.workspace !== workspace) return true;
    if (file.project.name !== project.name) {
      store.renameProject(file.project.name);
      store.flushSave();
    }
    store.markSaved(file.name, file.project);
    notify({ title: `Saved ${file.name}`, kind: "success" });
    return true;
  });
}

async function saveLessonNow() {
  settleEdits();
  await saveLesson();
}

export async function saveNow() {
  if (inLesson()) return saveLessonNow();
  // The desktop app has no browser storage to fall back on, so a new project asks where to save.
  if (isDesktop() && !entryOf()?.path) return save({ as: true });
  return saving(async () => {
    store.saveNow();
    const { workspace, project } = store.state;
    if (!writesFile()) {
      storeInBrowser();
      store.markSaved(undefined, project);
      return true;
    }
    const file = await saveToDisk(workspace, project);
    if (file && store.state.workspace === workspace) store.markSaved(file.name, project);
    return !!file;
  });
}

/** Saves one script: the project's file gets its changes and none of the other files'. */
export async function saveFileNow(scriptId: string) {
  if (inLesson()) return saveLessonNow();
  if (isDesktop() && !entryOf()?.path) return save({ as: true });
  settleEdits();
  store.flushSave();
  if (!projectWithSavedScript(store.state.workspace, store.state.project, scriptId))
    return saveNow();
  return saving(async () => {
    const { workspace, project } = store.state;
    const written = projectWithSavedScript(workspace, project, scriptId)!;
    if (!writesFile()) {
      storeInBrowser();
      store.markFileSaved(undefined, scriptId, written);
      return true;
    }
    const file = await saveToDisk(workspace, written);
    if (file && store.state.workspace === workspace)
      store.markFileSaved(file.name, scriptId, written);
    return !!file;
  });
}

/** Writes to the project's file without asking, when it is already linked and writable. */
export async function autoSave() {
  const entry = entryOf();
  if (!entry?.unsaved && !entry?.moved) return;
  // A new project in the desktop app has nowhere to go until someone saves it.
  if (isDesktop() && !entry.path) return;
  if (deviceSave.get().status === "saving") return;
  await saving(
    async () => {
      store.flushSave();
      const { workspace, project } = store.state;
      if (!writesFile()) {
        storeInBrowser();
        store.markSaved(undefined, project);
        return true;
      }
      const file = await saveToDisk(workspace, project, { quiet: true });
      if (file && store.state.workspace === workspace) store.markSaved(file.name, project);
      return !!file;
    },
    { quiet: true },
  );
}

let autoSaveTimer: ReturnType<typeof setTimeout> | undefined;
let autoSaveInterval: ReturnType<typeof setInterval> | undefined;

function scheduleAutoSave() {
  clearInterval(autoSaveInterval);
  const mode = getSetting("files.autoSave");
  if (mode === "off" || mode === "delay") return;
  autoSaveInterval = setInterval(() => void autoSave(), AUTO_SAVE_MS[mode]);
}

if (typeof window !== "undefined") {
  const stopEdits = store.onEdit(() => {
    if (getSetting("files.autoSave") !== "delay") return;
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => void autoSave(), AUTO_SAVE_MS.delay);
  });
  const stopSettings = onSettingsChange(scheduleAutoSave);
  scheduleAutoSave();
  import.meta.hot?.dispose(() => {
    stopEdits();
    stopSettings();
    clearTimeout(autoSaveTimer);
    clearInterval(autoSaveInterval);
  });
}

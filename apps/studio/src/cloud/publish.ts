import type { SaveProblem } from "@sprocket/course";
import { CLOUD } from "./extension.ts";
import { accountServer, authHeaders } from "../account/desktopAccount.ts";
import { getAccount, openSignIn, refreshAccount } from "../account/client.ts";
import { createRequest } from "../extensions/requests.ts";
import { kept } from "../hot.ts";
import { newId } from "../id";
import {
  apartFromCloud,
  findEntry,
  loadProject,
  projectFile,
  replaceStored,
} from "../project/files.ts";
import type { Project } from "../project/model.ts";
import { sameProject, store, type StudioState } from "../project/store.ts";
import { setItemMakingRoom } from "../project/storageRoom.ts";
import { getSetting } from "../settings.ts";
import { notify, showError } from "../editor/shell/notifications.ts";
import { originOf } from "./origin.ts";
import {
  cloudErrorText,
  cloudNeed,
  cloudSave,
  SIGNED_OUT,
  teamProblemOf,
  teamSaveRequest,
  type CloudNeed,
} from "./saveState.ts";
import { setTeamLink, teamLinkOf } from "./teamLink.ts";

// Sprocket Cloud: the project's `.sprocket` file kept in the signed-in person's account.

export const CLOUD_EXTENSION = CLOUD;

const publishedKey = (workspace: string) => `sprocket:published:${workspace}`;
const stoppedKey = (workspace: string) => `sprocket:upload-stopped:${workspace}`;
const offeredKey = (workspace: string) => `sprocket:upload-offered:${workspace}`;

export const uploading = kept(import.meta.hot, "uploading", () => createRequest(false));

/** The project whose last save uploads soon, if any. */
export const uploadWaiting = kept(import.meta.hot, "uploadWaiting", () =>
  createRequest<string | null>(null),
);
const UPLOAD_TIMEOUT_MS = 5 * 60 * 1000;

// Full storage mustn't make an upload that worked look like it failed.
function keepTime(key: string, at: number) {
  try {
    setItemMakingRoom(key, String(at));
  } catch {}
}

export function publishedAt(workspace: string): number | undefined {
  const at = Number(localStorage.getItem(publishedKey(workspace)));
  return Number.isFinite(at) && at > 0 ? at : undefined;
}

/** This device has the cloud's version from `at`, by the server's clock: the one an upload may replace. */
export function markVersion(workspace: string, at: number) {
  keepTime(publishedKey(workspace), at);
  localStorage.removeItem(stoppedKey(workspace));
}

/** After a cloud project is deleted, saving doesn't upload this device's copy until the person does. */
export const stopUploads = (workspace: string) => keepTime(stoppedKey(workspace), Date.now());

export const uploadsStopped = (workspace: string) =>
  localStorage.getItem(stoppedKey(workspace)) !== null;

const uploadedKey = (workspace: string) => `sprocket:uploaded:${workspace}`;
const uploaded = kept(import.meta.hot, "uploaded", () => new Map<string, Project>());
let compared: { a: Project; b: Project; same: boolean } | undefined;

/** The cloud has this project as it is here now, or as it was `at` that time. */
export function markUploaded(workspace: string, project?: Project, at = Date.now()) {
  if (project) uploaded.set(workspace, project);
  else uploaded.delete(workspace);
  keepTime(uploadedKey(workspace), at);
}

/** Whether the open project has something the cloud doesn't. */
export function cloudNeedOf({ workspace, project, owner }: StudioState): CloudNeed {
  if (owner || (!project.scenes.length && !project.files?.length)) return null;
  const uploadedAt = Number(localStorage.getItem(uploadedKey(workspace))) || undefined;
  const modified = findEntry(workspace)?.modified ?? 0;
  const was = uploaded.get(workspace);
  if (was) {
    if (compared?.a !== was || compared.b !== project)
      compared = { a: was, b: project, same: sameProject(was, project) };
    return cloudNeed({ uploadedAt, modified, same: compared.same });
  }
  const need = cloudNeed({ uploadedAt, modified });
  // Unchanged when it opens, so later edits compare with it, and undoing them all counts as no change.
  if (!need) uploaded.set(workspace, project);
  return need;
}

/** Whether a project on this device has edits since it was last the same as the cloud's. */
export function changedSinceCloud(workspace: string): boolean {
  if (workspace === store.state.workspace) store.flushSave();
  const uploadedAt = Number(localStorage.getItem(uploadedKey(workspace))) || undefined;
  const modified = findEntry(workspace)?.modified ?? 0;
  return cloudNeed({ uploadedAt, modified }) !== null;
}

/** The address of a cloud project: a team's, or the person's own. */
export const cloudAddress = (projectId: string, teamId?: string | null) =>
  `${accountServer()}/api/x/${CLOUD_EXTENSION}/${teamId ? `teams/${teamId}/` : ""}projects/${projectId}`;

/** The cloud's project was deleted: this device's copy is on its own, and stays out of the cloud. */
export function forgetCloud(workspace: string) {
  forgetVersion(workspace);
  stopUploads(workspace);
}

/** This device's copy isn't the cloud's anymore: it's as if it was never uploaded. */
function forgetVersion(workspace: string) {
  for (const key of [publishedKey, uploadedKey, sendingKey])
    localStorage.removeItem(key(workspace));
  uploaded.delete(workspace);
}

/**
 * Two devices changed one project. The version here becomes a project of its own, so neither
 * replaces the other. Undefined when it isn't on this device anymore, or already is one of its own.
 */
export function splitFromCloud(workspace: string, cloudId: string): Project | undefined {
  const link = teamLinkOf(workspace);
  const name =
    workspace === store.state.workspace ? store.state.project.name : findEntry(workspace)?.name;
  const next = copyApart(workspace, cloudId);
  if (!next) return;
  // Only on this device now, and never quietly added to the team as another project.
  setTeamLink(workspace, null);
  notify({
    title: link ? `Someone else changed ${name}` : `${name} also changed on another device`,
    detail: `Both versions are kept. The one from this device is now “${next.name}”.`,
    source: "Sprocket Cloud",
  });
  return next;
}

/** Gives the version here an ID and a name of its own. */
export function copyApart(workspace: string, cloudId: string): Project | undefined {
  let next: Project;
  if (workspace === store.state.workspace) {
    if (store.state.project.id !== cloudId) return;
    next = store.splitFromCloud();
  } else {
    const project = findEntry(workspace) && loadProject(workspace);
    if (project?.id !== cloudId) return;
    next = apartFromCloud(project);
    replaceStored(workspace, next);
  }
  forgetVersion(workspace);
  localStorage.removeItem(stoppedKey(workspace));
  if (auto.waiting?.workspace === workspace) auto.waiting = { workspace, project: next };
  return next;
}

const sendingKey = (workspace: string) => `sprocket:sending:${workspace}`;

/** Names an upload until the server answers, so trying again isn't taken for another device's. */
function sendingId(workspace: string): string {
  const key = sendingKey(workspace);
  const id = localStorage.getItem(key) ?? newId();
  try {
    localStorage.setItem(key, id);
  } catch {}
  return id;
}

interface Sent {
  status: number;
  ok: boolean;
  error?: string;
  updatedAt?: number;
  problem?: SaveProblem;
  /** Where this person moved the project since. */
  moved?: { team: string | null };
  /** It was deleted, and saving alone doesn't bring it back. */
  gone?: boolean;
}

async function send(
  workspace: string,
  id: string,
  project: Project,
  onSave: boolean,
): Promise<Sent> {
  const base = publishedAt(workspace);
  const query = new URLSearchParams({
    name: project.name,
    save: sendingId(workspace),
    type: project.type,
    ...originOf(workspace, project),
    ...(base !== undefined && { base: String(base) }),
    ...(onSave && { auto: "1" }),
  });
  const bytes = await projectFile(workspace, project);
  const response = await fetch(`${cloudAddress(id, teamLinkOf(workspace)?.id)}?${query}`, {
    // POST, not PUT: the desktop app's cross-origin requests don't allow PUT.
    method: "POST",
    credentials: "same-origin",
    headers: { ...(await authHeaders()), "content-type": "application/octet-stream" },
    body: new Blob([bytes as BlobPart]),
    // One that never answers would block every upload after it.
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  });
  const body = (await response.json().catch(() => ({}))) as Omit<Sent, "status" | "ok">;
  return { ...body, status: response.status, ok: response.ok };
}

/**
 * `quiet` has no sign-in page and no message: the status bar shows how it went. `of` is for uploads
 * on save, which don't bring a deleted project back.
 */
export async function uploadProject({ quiet = false, of }: { quiet?: boolean; of?: Saved } = {}) {
  if (uploading.get()) return;
  uploading.set(true);
  const workspace = of?.workspace ?? store.state.workspace;
  const open = workspace === store.state.workspace;
  const first = publishedAt(workspace) === undefined;
  if (auto.waiting?.workspace === workspace) stopWaiting();
  cloudSave.set({ status: "saving", workspace });
  const failed = (error: string, signedOut = false) =>
    cloudSave.set({ status: "failed", workspace, error, signedOut, at: Date.now() });
  try {
    const id = open ? store.projectId() : of?.project.id;
    let project = open ? store.state.project : of!.project;
    if (!id) throw new Error("This project hasn't been uploaded yet.");
    let startedAt = Date.now();
    let sent = await send(workspace, id, project, !!of);
    if (sent.moved) {
      setTeamLink(workspace, sent.moved.team === null ? null : { id: sent.moved.team, name: "" });
      sent = await send(workspace, id, project, !!of);
    }
    if (sent.status === 409 && !teamLinkOf(workspace)) {
      const apart = splitFromCloud(workspace, id);
      if (!apart) return cloudSave.set({ status: "idle" });
      project = apart;
      startedAt = Date.now();
      sent = await send(workspace, apart.id!, project, !!of);
    }
    if (sent.status === 401) {
      failed(SIGNED_OUT, true);
      if (!quiet) openSignIn("signIn", "save");
      return;
    }
    if (sent.gone) {
      stopUploads(workspace);
      cloudSave.set({ status: "idle" });
      return notify({
        title: `${project.name} isn't in Sprocket Cloud anymore`,
        detail: "Saving it won't upload it again. To keep it there, choose File > Save to Cloud.",
        source: "Sprocket Cloud",
      });
    }
    const { problem, error } = sent;
    if (problem) return askAboutTeam(workspace, project.name, problem, error ?? "", quiet);
    if (!sent.ok) throw new Error(error ?? "An unknown error occurred in Sprocket Cloud.");
    markVersion(workspace, sent.updatedAt ?? Date.now());
    localStorage.removeItem(sendingKey(workspace));
    markUploaded(workspace, project, startedAt);
    cloudSave.set({ status: "saved", workspace, at: Date.now() });
    // The status bar says it for the ones after.
    if (!quiet && first) {
      const team = teamLinkOf(workspace);
      notify({
        title: `Uploaded ${project.name} to ${team?.name || "Sprocket Cloud"}`,
        detail: team
          ? "Everyone in the team can edit it."
          : "Access your project from any device by going to File > Open... > Sprocket Cloud.",
        kind: "success",
      });
    }
  } catch (error) {
    const text = cloudErrorText(error, navigator.onLine);
    failed(text);
    if (!quiet) showError({ title: "Couldn't upload to Sprocket Cloud", detail: text });
  } finally {
    uploading.set(false);
  }
}

/** Nothing is replaced or sent until someone decides what happens to the version here. */
function askAboutTeam(
  workspace: string,
  name: string,
  problem: SaveProblem,
  error: string,
  quiet: boolean,
) {
  cloudSave.set({ status: "failed", workspace, error, problem, at: Date.now() });
  if (!quiet) return teamSaveRequest.set(workspace);
  notify({
    title: `${name} isn't saved to ${teamLinkOf(workspace)?.name || "the team"}`,
    detail: `${error} Your version is safe on this device.`,
    source: "Sprocket Cloud",
    actions: [{ label: "Resolve…", run: () => teamSaveRequest.set(workspace) }],
  });
}

function offerUpload(workspace: string) {
  try {
    if (localStorage.getItem(offeredKey(workspace))) return;
    localStorage.setItem(offeredKey(workspace), "1");
  } catch {
    return;
  }
  const { name } = store.state.project;
  notify({
    title: `Upload ${name} to Sprocket Cloud?`,
    detail: "Keep a copy with your account to open it on any device.",
    source: "Sprocket Cloud",
    actions: [{ label: "Upload", run: () => void uploadProject() }],
  });
}

// Auto save can save every second; the server takes 60 uploads an hour.
const AUTO_GAP_MS = 60 * 1000;

interface Saved {
  workspace: string;
  project: Project;
}

// Kept, so a hot update doesn't drop an upload that's waiting.
const auto = kept(import.meta.hot, "auto", () => ({
  last: 0,
  timer: undefined as ReturnType<typeof setTimeout> | undefined,
  waiting: null as Saved | null,
}));

function stopWaiting() {
  clearTimeout(auto.timer);
  auto.waiting = null;
  uploadWaiting.set(null);
}

function uploadWhenDue({ now = false } = {}) {
  clearTimeout(auto.timer);
  const { waiting } = auto;
  if (!waiting) return;
  const gone = !findEntry(waiting.workspace);
  const same = waiting.workspace === store.state.workspace && !cloudNeedOf(store.state);
  const stuck = teamProblemOf(cloudSave.get(), waiting.workspace);
  if (gone || same || stuck || uploadsStopped(waiting.workspace)) return stopWaiting();
  const wait = now ? 0 : auto.last + AUTO_GAP_MS - Date.now();
  if (wait > 0 || uploading.get()) {
    uploadWaiting.set(waiting.workspace);
    auto.timer = setTimeout(() => uploadWhenDue({ now }), Math.max(wait, 1000));
    return;
  }
  auto.last = Date.now();
  void uploadProject({ quiet: true, of: waiting });
}

/** Saving with the keys or the menu also uploads a project that's in the cloud, without the wait that auto save has. */
export function uploadSaved() {
  if (!getAccount()?.user) return;
  const { workspace, project, owner } = store.state;
  if (owner || uploadsStopped(workspace)) return;
  if (getSetting("cloud.upload") !== "auto" && !publishedAt(workspace) && !teamLinkOf(workspace))
    return;
  store.projectId();
  auto.waiting = { workspace, project };
  uploadWhenDue({ now: true });
}

function afterSave() {
  if (getAccount() === undefined) {
    void refreshAccount().then(() => getAccount() && afterSave());
    return;
  }
  if (!getAccount()?.user) return;
  const { workspace } = store.state;
  if (uploadsStopped(workspace)) return;
  if (getSetting("cloud.upload") === "auto") {
    store.projectId();
    auto.waiting = { workspace, project: store.state.project };
    uploadWhenDue();
  } else if (!publishedAt(workspace) && !teamLinkOf(workspace)) offerUpload(workspace);
}

/** Uploads or offers to upload after each save, by Settings > Upload Projects. Returns a stop function. */
export function watchSaves(): () => void {
  let workspace = store.state.workspace;
  let savedAt = store.state.savedAt;
  const stop = store.subscribe(() => {
    const next = store.state;
    if (next.workspace !== workspace) {
      workspace = next.workspace;
      savedAt = next.savedAt;
      // The project just left still gets its last save uploaded.
      uploadWhenDue({ now: true });
      return;
    }
    if (next.savedAt === savedAt) return;
    savedAt = next.savedAt;
    if (savedAt !== null) afterSave();
  });
  uploadWhenDue();
  return () => {
    stop();
    clearTimeout(auto.timer);
  };
}

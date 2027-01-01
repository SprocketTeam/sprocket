import { unzipSync } from "fflate";
import { getAccount, onAccountChange, openSignIn, refreshAccount } from "../account/client.ts";
import { leaveOnPurpose } from "../editor/projects/onPurpose.ts";
import { notify } from "../editor/shell/notifications.ts";
import { createRequest } from "../extensions/requests.ts";
import { kept } from "../hot.ts";
import { newId } from "../id";
import { assetsOf, copyAssets, removeAllAssets } from "../project/assets.ts";
import {
  commitsKey,
  fromFile,
  loadProject,
  projectFile,
  projectKey,
  storeAssetFiles,
  timelineKey,
  UNPACKED_LIMITS,
  type AssetFiles,
} from "../project/files.ts";
import {
  deleteRepo,
  onGitEvent,
  packRepo,
  refreshGit,
  unpackRepo,
} from "../project/git/session.ts";
import {
  isLessonWorkspace,
  lessonOfWorkspace,
  lessonWorkspace,
  oldLessonWorkspace,
  unsentLessons,
} from "../project/lessonWorkspace.ts";
import type { Project } from "../project/model.ts";
import { store } from "../project/store.ts";
import {
  LESSON_BYTES,
  type LessonProjectReply,
  type SaveLessonReply,
  type SaveLessonRequest,
} from "./api.ts";

// Keeps the open lesson in the learner's account (ADR 0118). An edit is on this device only until the
// server has it, under the learner's own workspace. A save names the version it was made from, so it
// never replaces another device's.

export type LessonSave =
  | { status: "saved" | "saving" }
  /** The changes wait on this device. */
  | { status: "offline" }
  | { status: "conflict" }
  | { status: "failed"; error: string; signedOut?: boolean };

/** Where the open lesson's save stands, or null when no lesson is open. */
export const lessonSave = kept(import.meta.hot, "lessonSave", () =>
  createRequest<LessonSave | null>(null),
);

export type Version = "this" | "other";
/** Asks which of two devices' versions to keep; undefined when they didn't choose. */
type AskVersion = (started: { over: boolean }) => Promise<Version | undefined>;

interface Unsent {
  base: number | null;
  save: string;
  version: string;
}

interface Session extends Unsent {
  lesson: string;
  user: string;
  workspace: string;
  project: Project;
  changes: number;
  sending?: Promise<void>;
  timer?: ReturnType<typeof setTimeout>;
  sentAt: number;
  tries: number;
  /** Waits for someone to choose a version. */
  conflict?: { over: boolean };
  /** Its repo has commits, so a save without them would lose them. */
  repo?: boolean;
  release?: () => void;
  /** Settles once this tab gives the lesson up. */
  held?: Promise<void>;
}

const state = kept(import.meta.hot, "state", () => ({
  open: null as Session | null,
  /** Lessons that closed before their last save went through. */
  closed: new Map<string, Session>(),
  ask: null as AskVersion | null,
  /** A version from the account is going into the store, which isn't a change to send. */
  loading: false,
  toldOffline: false,
  lookedAt: 0,
  stop: null as (() => void) | null,
}));

const SETTLE_MS = 2000;
/** The server takes 600 saves an hour. */
const GAP_MS = 7000;
const LIMIT_MS = 60_000;
const LOOK_MS = 15_000;
/** What a browser still sends while its tab closes. */
const KEEPALIVE_BYTES = 60_000;

const UNSENT = "sprocket:unsent-lesson:";
/** Lesson workspaces with files on this device. */
const HERE = "sprocket:lessons-here";
const lock = (workspace: string) => `sprocket:lesson:${workspace}`;

const TOO_BIG = "This lesson's project is too big to save. Delete images or sounds that you added.";

const isOpen = (s: Session) => state.open === s;
const isUnsent = (s: Session) => unsentLessons.has(s.workspace);
const show = (s: Session, next: LessonSave) => isOpen(s) && lessonSave.set(next);

function readUnsent(workspace: string): Unsent | undefined {
  try {
    return (JSON.parse(localStorage.getItem(UNSENT + workspace) ?? "null") as Unsent) ?? undefined;
  } catch {
    return undefined;
  }
}

function keepUnsent({ workspace, base, save, version }: Session) {
  unsentLessons.add(workspace);
  try {
    localStorage.setItem(UNSENT + workspace, JSON.stringify({ base, save, version }));
  } catch {
    // It stays in memory, and the message about being offline says so.
  }
}

function readHere(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(HERE) ?? "[]");
    return Array.isArray(list) ? list.filter((w): w is string => typeof w === "string") : [];
  } catch {
    return [];
  }
}

function markHere(workspace: string, here: boolean) {
  const rest = readHere().filter((w) => w !== workspace);
  try {
    localStorage.setItem(HERE, JSON.stringify(here ? [...rest, workspace] : rest));
  } catch {}
}

const locks = () => (typeof navigator === "undefined" ? undefined : navigator.locks);

/** Runs `work` unless a tab has this lesson open. */
async function ifNobodyHas(workspace: string, work: () => Promise<void>) {
  await locks()?.request(lock(workspace), { ifAvailable: true }, async (held) => {
    if (held && store.state.workspace !== workspace) await work();
  });
}

/** Removes what this device still has of a lesson that the account has. */
const cleanUp = (workspace: string) =>
  ifNobodyHas(workspace, async () => {
    if (localStorage.getItem(UNSENT + workspace)) return;
    for (const key of [projectKey, timelineKey, commitsKey])
      localStorage.removeItem(key(workspace));
    await removeAllAssets(workspace);
    await deleteRepo(workspace);
    markHere(workspace, false);
  }).catch(() => {});

/** This tab has the lesson, so no other cleans up its files. */
function hold(s: Session): Promise<void> {
  const manager = locks();
  if (!manager) return Promise.resolve();
  return new Promise((granted) => {
    s.held = manager
      .request(lock(s.workspace), { mode: "shared" }, () => {
        granted();
        return new Promise<void>((resolve) => (s.release = resolve));
      })
      .catch(() => granted());
  });
}

const address = (lesson: string) =>
  `${location.origin}/api/academy/projects/${encodeURIComponent(lesson)}`;

async function answer<T>(request: Promise<Response>): Promise<{ status: number; data?: T }> {
  try {
    const response = await request;
    return {
      status: response.status,
      data: (await response.json().catch(() => undefined)) as T | undefined,
    };
  } catch {
    return { status: 0 };
  }
}

const load = (lesson: string, have: number | null) =>
  answer<LessonProjectReply & { error?: string }>(
    fetch(`${address(lesson)}${have === null ? "" : `?have=${have}`}`, {
      credentials: "same-origin",
      cache: "no-store",
    }),
  );

const toBase64 = (bytes: Uint8Array) => {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

interface Opened {
  project: Project;
  files: AssetFiles;
  repo?: AssetFiles;
}

function readFile(base64: string): Opened {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const { project, files } = fromFile(bytes, "This lesson's project");
  let total = 0;
  const repo = unzipSync(bytes, {
    filter: ({ name, originalSize }) =>
      name.startsWith(".git/") && (total += originalSize) <= UNPACKED_LIMITS.text,
  });
  return { project, files, ...(Object.keys(repo).length && { repo }) };
}

/** Puts a version's images and commits on this device. */
async function putFiles(workspace: string, { project, files, repo }: Opened) {
  markHere(workspace, true);
  await storeAssetFiles(workspace, project, files);
  if (repo) await unpackRepo(workspace, repo);
}

async function lessonFile(s: Session, project: Project) {
  const repo = await packRepo(s.workspace).catch((error: unknown) => {
    if (s.repo) throw error;
    return undefined;
  });
  if (repo) s.repo = true;
  return projectFile(s.workspace, project, undefined, repo);
}

/** Moves a project from before accounts had them to this learner. */
async function takeOld(lesson: string, workspace: string): Promise<Project | undefined> {
  const old = oldLessonWorkspace(lesson);
  const project = loadProject(old);
  if (!project) return;
  await copyAssets(
    old,
    workspace,
    assetsOf(project).map((a) => a.id),
  );
  const repo = await packRepo(old).catch(() => undefined);
  if (repo) await unpackRepo(workspace, repo);
  return project;
}

function removeOld(lesson: string) {
  const old = oldLessonWorkspace(lesson);
  for (const key of [projectKey, timelineKey, commitsKey]) localStorage.removeItem(key(old));
  void removeAllAssets(old);
  void deleteRepo(old);
}

export interface Prepared {
  workspace: string;
  /** What to open instead of the lesson's starter. */
  project?: Project;
  /** They hadn't opened this lesson before. */
  first: boolean;
  /** Call it once the project is open. */
  opened(): void;
}

/** Gets someone's project in a lesson ready to open, or says why it can't be. */
export async function prepareLesson(
  lesson: string,
): Promise<Prepared | { status: number; error?: string }> {
  const already = state.open;
  if (already?.lesson === lesson && store.state.workspace === already.workspace)
    return {
      workspace: already.workspace,
      first: false,
      opened: () => void lookForNewer(),
    };
  // Its last changes go first, so what comes back has them.
  const before = [...state.closed.values()].find((s) => s.lesson === lesson);
  if (before) await send(before);
  const { status, data } = await load(lesson, null);
  if (status !== 200 || !data) return { status, ...(data?.error && { error: data.error }) };
  const { user, version, saved, changed, startedAt } = data;
  const workspace = lessonWorkspace(lesson, user);
  const closed = state.closed.get(workspace);
  const left = readUnsent(workspace) ?? closed;
  const session: Session = {
    lesson,
    user,
    workspace,
    version,
    base: saved && saved !== "same" ? saved.updatedAt : null,
    save: newId(),
    project: store.state.project,
    changes: 0,
    sentAt: 0,
    tries: 0,
  };
  let project: Project | undefined;
  let old = false;
  const waiting = left && (closed?.project ?? loadProject(workspace));
  await hold(session);
  try {
    if (left && waiting) {
      project = waiting;
      session.base = left.base;
      session.save = left.save;
      session.repo = closed?.repo;
    } else if (saved && saved !== "same") {
      const read = readFile(saved.file);
      await putFiles(workspace, read);
      project = read.project;
      session.repo = !!read.repo;
    } else {
      project = await takeOld(lesson, workspace);
      old = !!project;
    }
  } catch (error) {
    session.release?.();
    return { status: 500, error: error instanceof Error ? error.message : String(error) };
  }
  const unsent = old || !!waiting;
  return {
    workspace,
    ...(project && { project }),
    first: startedAt === null && !project,
    opened: () => {
      clearTimeout(closed?.timer);
      state.closed.delete(workspace);
      begin(session);
      if (unsent) {
        keepUnsent(session);
        session.changes++;
        // The old copy goes only once the browser has it under the learner's own.
        if (store.saveNow().ok && old) removeOld(lesson);
        void send(session);
      } else {
        localStorage.removeItem(UNSENT + workspace);
        localStorage.removeItem(projectKey(workspace));
      }
      if (changed && !waiting)
        notify({
          title: "This lesson has a new starting project",
          detail: "Yours is as you left it. Start Over in the File menu opens the new one.",
        });
    },
  };
}

function begin(s: Session) {
  state.open = s;
  state.lookedAt = Date.now();
  s.project = store.state.project;
  markHere(s.workspace, true);
  lessonSave.set({ status: "saved" });
}

/** Another project opened: the last changes go now, and then this device's copy. */
function end(s: Session) {
  state.open = null;
  lessonSave.set(null);
  s.release?.();
  if (!isUnsent(s)) return tidy(s);
  state.closed.set(s.workspace, s);
  void send(s);
}

const tidy = (s: Session) => void (s.held ?? Promise.resolve()).then(() => cleanUp(s.workspace));

function changed() {
  const s = state.open;
  if (!s || state.loading || store.state.workspace !== s.workspace) return;
  s.project = store.state.project;
  s.changes++;
  if (!isUnsent(s)) keepUnsent(s);
  if (s.conflict || s.tries) return;
  show(s, { status: "saving" });
  schedule(s, Math.max(SETTLE_MS, s.sentAt + GAP_MS - Date.now()));
}

function schedule(s: Session, ms: number) {
  clearTimeout(s.timer);
  s.timer = setTimeout(() => void send(s), ms);
}

/** Sends what the account doesn't have; one save of a lesson at a time. */
function send(s: Session, { closing = false } = {}): Promise<void> {
  clearTimeout(s.timer);
  if (!isUnsent(s) || s.conflict) return s.sending ?? Promise.resolve();
  return (s.sending ??= sendNow(s, closing).then((again) => {
    s.sending = undefined;
    if (again) schedule(s, isOpen(s) ? GAP_MS : 0);
  }));
}

/** True when it changed again while it was sent. */
async function sendNow(s: Session, closing: boolean): Promise<boolean | void> {
  const { changes, project, save, base, version, user } = s;
  show(s, { status: "saving" });
  let sent: { status: number; data?: SaveLessonReply };
  try {
    const bytes = await lessonFile(s, project);
    if (bytes.length > LESSON_BYTES) return failed(s, TOO_BIG);
    const body = JSON.stringify({
      user,
      file: toBase64(bytes),
      version,
      base,
      save,
    } satisfies SaveLessonRequest);
    sent = await answer<SaveLessonReply>(
      fetch(address(s.lesson), {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body,
        keepalive: closing && body.length < KEEPALIVE_BYTES,
      }),
    );
  } catch (error) {
    return failed(s, error instanceof Error ? error.message : String(error));
  }
  s.sentAt = Date.now();
  const { status, data } = sent;
  if (status === 200 && typeof data?.updatedAt === "number") {
    s.base = data.updatedAt;
    s.save = newId();
    s.tries = 0;
    if (s.changes !== changes) {
      keepUnsent(s);
      return true;
    }
    forget(s);
    show(s, { status: "saved" });
    return backOnline();
  }
  if (status === 0 || status >= 500) return offline(s);
  if (status === 429) {
    s.tries++;
    return schedule(s, LIMIT_MS);
  }
  if (status === 409) return conflict(s, data?.updatedAt === null);
  if (status === 401) {
    failed(s, "You're signed out. Your changes are kept on this device until you sign in.", true);
    return void refreshAccount();
  }
  failed(s, data?.error ?? "Sprocket didn't take the save.");
}

function forget(s: Session) {
  unsentLessons.delete(s.workspace);
  localStorage.removeItem(UNSENT + s.workspace);
  if (isOpen(s)) return store.sentToAccount();
  localStorage.removeItem(projectKey(s.workspace));
  state.closed.delete(s.workspace);
  tidy(s);
}

function failed(s: Session, error: string, signedOut = false) {
  s.tries = 0;
  const before = lessonSave.get();
  if (isOpen(s) && !(before?.status === "failed" && before.error === error))
    notify({
      title: "Couldn't save this lesson",
      detail: error,
      kind: "error",
      ...(signedOut && {
        actions: [{ label: "Sign In", run: () => openSignIn("signIn", "save") }],
      }),
    });
  show(s, { status: "failed", error, ...(signedOut && { signedOut }) });
}

function offline(s: Session) {
  schedule(s, Math.min(60_000, 5000 * 2 ** s.tries++));
  show(s, { status: "offline" });
  tellOffline(s);
}

function tellOffline(s: Session) {
  if (state.toldOffline || !isOpen(s)) return;
  state.toldOffline = true;
  notify({
    title: navigator.onLine === false ? "You're offline" : "Couldn't reach Sprocket",
    detail: store.secure().ok
      ? "Your changes are kept on this device, and they save when the connection is back."
      : "This browser couldn't keep your changes. Leave this tab open until the connection is back.",
    kind: "warning",
  });
}

function backOnline() {
  if (!state.toldOffline || (state.open && isUnsent(state.open))) return;
  state.toldOffline = false;
  notify({ title: "You're back online", detail: "Your changes are saved.", kind: "success" });
}

/** Two devices changed the lesson. Nothing is sent or replaced until someone picks a version. */
function conflict(s: Session, over: boolean) {
  s.conflict = { over };
  // One that closed waits on this device, and asks when it opens again.
  if (!isOpen(s)) return;
  show(s, { status: "conflict" });
  void choose(s);
}

let choosing = false;

async function choose(s: Session) {
  if (choosing || !state.ask || !s.conflict) return;
  choosing = true;
  try {
    const picked = await state.ask(s.conflict);
    if (!picked || !isOpen(s)) return;
    const { status, data } = await load(s.lesson, null);
    if (status !== 200 || !data || data.user !== s.user || !isOpen(s))
      return void notify({
        title: "Couldn't load the other version",
        detail: "Check your connection, then choose again from the status bar.",
        kind: "warning",
      });
    const saved = data.saved && data.saved !== "same" ? data.saved : null;
    const other = saved && readFile(saved.file);
    if (other && picked === "this") {
      await storeAssetFiles(s.workspace, other.project, other.files);
      store.noteVersion(other.project, "Saved on another device");
    }
    if (!isOpen(s)) return;
    s.conflict = undefined;
    s.base = saved?.updatedAt ?? null;
    s.save = newId();
    s.version = data.version;
    if (picked === "this") {
      keepUnsent(s);
      return void send(s);
    }
    await replace(s, other);
  } catch (error) {
    failed(s, error instanceof Error ? error.message : String(error));
  } finally {
    choosing = false;
  }
}

/** Opens the account's version, or the starter when it has none. Undo brings this device's back. */
async function replace(s: Session, other: Opened | null) {
  if (other) await putFiles(s.workspace, other);
  if (!isOpen(s)) return;
  state.loading = true;
  try {
    store.startOver(other?.project, other ? "Opened the version from your account" : undefined);
  } finally {
    state.loading = false;
  }
  s.project = store.state.project;
  if (other) s.repo = !!other.repo;
  forget(s);
  show(s, { status: "saved" });
  if (other?.repo) void refreshGit();
}

/** Another device may have saved since. With nothing to send here, its version opens. */
async function lookForNewer() {
  const s = state.open;
  if (!s || isUnsent(s) || s.sending || store.state.running) return;
  if (Date.now() - state.lookedAt < LOOK_MS) return;
  state.lookedAt = Date.now();
  const { status, data } = await load(s.lesson, s.base);
  if (status !== 200 || data?.user !== s.user || !data.saved || data.saved === "same") return;
  try {
    const other = readFile(data.saved.file);
    // They may have started to edit in the meantime.
    if (!isOpen(s) || isUnsent(s) || s.sending || store.state.running) return;
    s.base = data.saved.updatedAt;
    s.version = data.version;
    await replace(s, other);
  } catch (error) {
    failed(s, error instanceof Error ? error.message : String(error));
  }
}

/** Save, for a lesson: it does by itself what this does now, or asks again about two versions. */
export async function saveLesson() {
  const s = state.open;
  if (!s) return;
  if (s.conflict) return choose(s);
  s.tries = 0;
  if (isUnsent(s)) await send(s);
}

/** Whether leaving the page would lose changes: they aren't in the account, and the browser didn't keep them. */
export const lessonAtRisk = () => !!state.open && isUnsent(state.open) && !store.secure().ok;

/** Sends what waits here for whoever is signed in, and removes what the account has. */
function sendWaiting() {
  const user = getAccount()?.user?.id;
  for (const workspace of readHere()) {
    if (state.open?.workspace === workspace || state.closed.has(workspace)) continue;
    const left = readUnsent(workspace);
    if (!left) {
      void cleanUp(workspace);
      continue;
    }
    const at = lessonOfWorkspace(workspace);
    if (!at || at.user !== user) continue;
    void ifNobodyHas(workspace, async () => {
      const project = loadProject(workspace);
      if (!project || state.closed.has(workspace)) return;
      const s: Session = { ...at, ...left, workspace, project, changes: 0, sentAt: 0, tries: 0 };
      // The commits on this device can't be left out of the file without a word.
      s.repo = true;
      unsentLessons.add(workspace);
      state.closed.set(workspace, s);
      await send(s);
    })
      .then(() => cleanUp(workspace))
      .catch(() => {});
  }
}

function accountChanged() {
  const account = getAccount();
  if (!account) return;
  const s = state.open;
  // Someone else's lesson mustn't stay on the screen. Reloading opens this account's, or asks to sign in.
  if (s && account.user?.id !== s.user) {
    if (isUnsent(s) && !store.secure().ok) return;
    leaveOnPurpose(() => location.reload());
    return;
  }
  if (s && isUnsent(s) && !s.conflict) void send(s);
  sendWaiting();
}

function online() {
  for (const s of [state.open, ...state.closed.values()]) {
    if (!s) continue;
    s.tries = 0;
    void send(s);
  }
  if (state.open && !isUnsent(state.open)) {
    lessonSave.set({ status: "saved" });
    backOnline();
  }
  sendWaiting();
}

/** Starts keeping lessons in the account. Returns a function that stops it. */
export function watchLessons(ask: AskVersion): () => void {
  // The extension starts again after a hot update, or when it's turned back on.
  state.stop?.();
  state.ask = ask;
  if (typeof window === "undefined") return () => {};
  const onOffline = () => {
    const s = state.open;
    if (!s) return;
    show(s, { status: "offline" });
    tellOffline(s);
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") return void lookForNewer();
    if (state.open) void send(state.open, { closing: true });
  };
  const stops = [
    store.onProjectChange(changed),
    onGitEvent(changed),
    store.subscribe(() => {
      const s = state.open;
      if (s && store.state.workspace !== s.workspace) end(s);
    }),
    onAccountChange(accountChanged),
  ];
  window.addEventListener("online", online);
  window.addEventListener("offline", onOffline);
  document.addEventListener("visibilitychange", onVisible);
  if (getAccount()) sendWaiting();
  return (state.stop = () => {
    for (const stop of stops) stop();
    window.removeEventListener("online", online);
    window.removeEventListener("offline", onOffline);
    document.removeEventListener("visibilitychange", onVisible);
    state.stop = null;
  });
}

export const inLesson = () => isLessonWorkspace(store.state.workspace);

import { findEntry } from "../../project/files.ts";
import { projectUnsaved } from "../../project/savedScripts.ts";
import { store } from "../../project/store.ts";
import { getSetting } from "../../settings.ts";
import { createRequest } from "../../extensions/requests.ts";
import { inLesson, lessonAtRisk } from "../../course/lessonSave.ts";
import { save } from "./actions.ts";
import { leavingOnPurpose } from "./onPurpose.ts";

export interface SaveState {
  stored: boolean;
  fileBehind?: string;
}

export const mayLoseWork = (state: SaveState) => !state.stored || state.fileBehind !== undefined;

let leaving = false;

export function allowLeaving() {
  leaving = true;
}

export function settleSave(): SaveState {
  const workspace = store.state.workspace;
  if (!workspace) return { stored: true };
  if (inLesson()) return { stored: !lessonAtRisk() };
  let stored: boolean;
  try {
    stored = store.secure().ok;
  } catch {
    stored = false;
  }
  const file = unsavedFile();
  return { stored, ...(file && { fileBehind: file }) };
}

export function unsavedFile() {
  const entry = findEntry(store.state.workspace);
  return entry?.file && projectUnsaved(entry) ? entry.file : undefined;
}

export const wouldLoseWork = () => !leaving && mayLoseWork(settleSave());

/** The browser asks before a tab with a project open closes, so Command-W can't close it by accident. */
export const asksBeforeClosing = () =>
  !leaving && !leavingOnPurpose() && !!store.state.workspace && getSetting("browser.confirmClose");

export async function saveBeforeLeaving() {
  await save();
  if (inLesson()) return !lessonAtRisk();
  const entry = findEntry(store.state.workspace);
  return !mayLoseWork(settleSave()) || Boolean(entry?.file && !projectUnsaved(entry));
}

export interface LeaveRequest {
  verb: "Quit" | "Reload";
  proceed: () => void;
}

/** What the unsaved-changes dialog is asking about, if anything. */
export const leaveRequest = createRequest<LeaveRequest | null>(null);

/** Runs `proceed` now, or after asking when leaving would lose work. */
export function confirmLeave(request: LeaveRequest) {
  if (wouldLoseWork()) leaveRequest.set(request);
  else request.proceed();
}

export function reloadPage() {
  allowLeaving();
  location.reload();
}

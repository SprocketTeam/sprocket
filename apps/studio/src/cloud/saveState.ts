import type { SaveProblem } from "@sprocket/course";
import { createRequest } from "../extensions/requests.ts";
import { kept } from "../hot.ts";

export type CloudSave =
  | { status: "idle" }
  | { status: "saving"; workspace: string }
  | { status: "saved"; workspace: string; at: number }
  | {
      status: "failed";
      workspace: string;
      error: string;
      signedOut?: boolean;
      /** A team's project that someone has to decide about first (ADR 0106). */
      problem?: SaveProblem;
      at: number;
    };

export const cloudSave = kept(import.meta.hot, "cloudSave", () =>
  createRequest<CloudSave>({ status: "idle" }),
);

/** The cloud save to show for `workspace`: another project's doesn't count. */
export function cloudSaveFor(state: CloudSave, workspace: string): CloudSave {
  return state.status !== "idle" && state.workspace === workspace ? state : { status: "idle" };
}

/** The project whose team save someone is deciding about, if any. */
export const teamSaveRequest = createRequest<string | null>(null);

/** Why a project can't go to its team, until someone decides. */
export function teamProblemOf(state: CloudSave, workspace: string): SaveProblem | undefined {
  const own = cloudSaveFor(state, workspace);
  return own.status === "failed" ? own.problem : undefined;
}

/** Why a project has something to save to the cloud, or null when the cloud has it as it is. */
export type CloudNeed = "new" | "changed" | null;

export function cloudNeed(at: {
  /** When this device last uploaded or downloaded it, by this device's clock. */
  uploadedAt: number | undefined;
  /** When it was last edited here. */
  modified: number;
  /** Whether it's still the version uploaded, when that version is at hand. */
  same?: boolean;
}): CloudNeed {
  if (at.uploadedAt === undefined) return "new";
  const same = at.same ?? at.modified <= at.uploadedAt;
  return same ? null : "changed";
}

export const SIGNED_OUT = "You're signed out of Sprocket Cloud.";
export const OFFLINE = "You're offline.";
const UNREACHABLE = "Couldn't reach Sprocket Cloud.";

/** What went wrong, in words for the status bar: the server's own message when it sent one. */
export function cloudErrorText(error: unknown, online: boolean): string {
  if (!online) return OFFLINE;
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  // fetch's network errors differ by browser: "Failed to fetch", "Load failed", "NetworkError…".
  if (error instanceof DOMException && error.name === "TimeoutError")
    return "The upload took too long.";
  if (error instanceof TypeError || /failed to fetch|load failed|networkerror/i.test(message))
    return UNREACHABLE;
  return message.trim() || "Cloud didn't take the project.";
}

export type LocalSave =
  | { kind: "path"; path: string }
  | { kind: "file"; name: string }
  | { kind: "browser"; desktop: boolean };

/** Where the project is kept on this device, by what saving it really writes (project/files.ts). */
export function localSaveOf(
  entry: { file?: string; path?: string } | undefined,
  { desktop, picker }: { desktop: boolean; picker: boolean },
): LocalSave {
  if (desktop && entry?.path) return { kind: "path", path: entry.path };
  // Without the file picker, saving downloads a copy once; edits after that stay in the browser.
  if (!desktop && picker && entry?.file) return { kind: "file", name: entry.file };
  return { kind: "browser", desktop };
}

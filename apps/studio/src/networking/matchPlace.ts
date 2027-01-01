import type { MatchPlace, Socket } from "@sprocket/multiplayer";

// Where "join a match" goes (ADR 0067): a shared project's matches on the rooms server, or a match
// in this page for a project that's being made.

export interface LocalMatch {
  open: () => Socket;
  stop: () => void;
}

let shared: { share: string; version: number } | undefined;
let start: (() => Promise<LocalMatch | undefined>) | undefined;
let local: LocalMatch | undefined;

export function setSharedMatch(share: string, version: number) {
  shared = { share, version };
}

/** The shared project being played, which its public rooms belong to; nothing in the studio and in exports. */
export const sharedProject = () => shared?.share;

/** How Run starts a match of its own. It's made on the first join, and ends with the run. */
export function setLocalMatch(make: typeof start) {
  local?.stop();
  local = undefined;
  start = make;
}

export async function matchPlace(): Promise<MatchPlace | undefined> {
  if (shared) return shared;
  const from = start;
  if (!local) {
    const made = await from?.();
    // Stopped while it started.
    if (start !== from) made?.stop();
    else local = made;
  }
  return local && { open: local.open };
}

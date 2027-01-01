import { viewKind } from "./liveChanges.ts";
import type { CloneView } from "./session.ts";
import type { StudioState } from "./store.ts";

const NO_CLONES: CloneView[] = [];
let last: { of: StudioState; saved: StudioState } | undefined;

/**
 * The state a view that edits reads: the running project, or the scene as saved, as Live Changes
 * says (ADR 0027).
 */
export function editState(s: StudioState): StudioState {
  if (!s.running || s.liveChanges[viewKind(s.project)]) return s;
  if (last?.of === s) return last.saved;
  const saved = {
    ...s,
    running: false,
    live: null,
    clones: NO_CLONES,
    view: null,
    playingScene: null,
    playingTree: null,
  };
  last = { of: s, saved };
  return saved;
}

export const seenBy = (s: StudioState, editing: boolean) => (editing ? editState(s) : s);

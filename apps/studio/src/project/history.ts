import { UndoHistory } from "@sprocket/ui/lib/undo";
import { allScripts, findScript, updateScript, type Project } from "./model.ts";

export const UNDO_BURST_MS = 800;
export const UNDO_LIMIT = 200;

/**
 * One step in the editor's single history. A project step keeps the whole project before and
 * after; a blocks step points at one event group in a script's Blockly workspace, which keeps
 * the events itself. `chained` steps are undone and redone with the step under them.
 */
export type HistoryEntry<P = Project> =
  | {
      kind: "project";
      label: string;
      key: string;
      at: number;
      before: P;
      after: P;
      chained?: boolean;
    }
  | { kind: "blocks"; scriptId: string; group: string; did?: BlocksEdit; chained?: boolean };

/** What an event group did on the canvas, for the Undo History panel. */
export type BlocksEdit = "added" | "deleted" | "moved" | "edited";

/** A drag that ends in the trash deleted the block; a block swapped for another was edited. */
const both = (first: BlocksEdit | undefined, next: BlocksEdit | undefined) =>
  !next || next === "moved" || first === next
    ? first
    : first === "moved" || !first
      ? next
      : ("edited" as const);

/** The editor's history: project edits and event groups of the block canvas in one order. */
export class History<P = Project> extends UndoHistory<HistoryEntry<P>> {
  constructor(limit = UNDO_LIMIT) {
    super(limit);
  }

  /** Edits with the same non-empty key within a burst are one step. */
  pushProject(edit: {
    label: string;
    key?: string;
    before: P;
    after: P;
    at: number;
    chained?: boolean;
  }) {
    const key = edit.key ?? "";
    const last = this.peekUndo();
    if (
      !edit.chained &&
      key &&
      last?.kind === "project" &&
      last.key === key &&
      edit.at - last.at < UNDO_BURST_MS
    )
      return this.add({ ...last, after: edit.after, at: edit.at }, true);
    this.add({
      kind: "project",
      label: edit.label,
      key,
      at: edit.at,
      before: edit.before,
      after: edit.after,
      ...(edit.chained && { chained: true }),
    });
  }

  /** A Blockly event group; ungrouped events are a step each, as Blockly undoes them. */
  pushBlocks(scriptId: string, group: string, did?: BlocksEdit) {
    const last = this.peekUndo();
    if (group && last?.kind === "blocks" && last.scriptId === scriptId && last.group === group) {
      const merged = both(last.did, did);
      if (merged !== last.did || this.canRedo()) this.add({ ...last, did: merged }, true);
      return;
    }
    this.add({ kind: "blocks", scriptId, group, ...(did && { did }) });
  }
}

const scriptKey = (project: Project, id: string) => {
  const script = findScript(project, id)?.script;
  return script && JSON.stringify(script);
};

/**
 * `target` (a step's before or after), except scripts the step didn't change keep what they
 * have now: undoing an Inspector edit leaves every script as it is.
 */
export function keepUntouched(
  target: Project,
  before: Project,
  after: Project,
  current: Project,
): Project {
  let result = target;
  for (const { script } of allScripts(target)) {
    if (scriptKey(before, script.id) !== scriptKey(after, script.id)) continue;
    const now = findScript(current, script.id)?.script;
    if (!now || now === script) continue;
    result = updateScript(result, script.id, () => now);
  }
  return result;
}

/** Scripts that are new, gone, or different between two versions of a project. */
export function changedScripts(from: Project, to: Project): string[] {
  const ids = new Set([
    ...allScripts(from).map((r) => r.script.id),
    ...allScripts(to).map((r) => r.script.id),
  ]);
  return [...ids].filter((id) => scriptKey(from, id) !== scriptKey(to, id));
}

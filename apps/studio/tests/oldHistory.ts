import { emit } from "../src/listeners.ts";
import type { BlocksEdit, HistoryEntry } from "../src/project/history.ts";
import type { Project } from "../src/project/model.ts";

// The history before ui-sdk's undo stack (b43138d), for history.fuzz.test.ts to compare with.
const UNDO_BURST_MS = 800;
const UNDO_LIMIT = 200;

/** A drag that ends in the trash deleted the block; a block swapped for another was edited. */
const both = (first: BlocksEdit | undefined, next: BlocksEdit | undefined) =>
  !next || next === "moved" || first === next
    ? first
    : first === "moved" || !first
      ? next
      : ("edited" as const);

interface HistorySteps<P = Project> {
  done: HistoryEntry<P>[][];
  undone: HistoryEntry<P>[][];
}

export class OldHistory<P = Project> {
  private undos: HistoryEntry<P>[] = [];
  private redos: HistoryEntry<P>[] = [];
  /** Called when a new step drops steps that could have been redone. */
  onRedoDropped?: () => void;

  private listeners = new Set<() => void>();
  private shown?: HistorySteps<P>;

  constructor(private limit = UNDO_LIMIT) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  private changed() {
    this.shown = undefined;
    emit([...this.listeners]);
  }

  /** What each undo and redo takes, oldest first: a step's first edit, with any chained to it. */
  steps = (): HistorySteps<P> => {
    const grouped = (entries: HistoryEntry<P>[]) => {
      const steps: HistoryEntry<P>[][] = [];
      for (const entry of entries)
        if (entry.chained && steps.length) steps.at(-1)!.push(entry);
        else steps.push([entry]);
      return steps;
    };
    return (this.shown ??= {
      done: grouped(this.undos),
      undone: grouped(this.redos.toReversed()),
    });
  };

  canUndo() {
    return this.undos.length > 0;
  }

  canRedo() {
    return this.redos.length > 0;
  }

  peekUndo(): HistoryEntry<P> | undefined {
    return this.undos.at(-1);
  }

  peekRedo(): HistoryEntry<P> | undefined {
    return this.redos.at(-1);
  }

  get size() {
    return { undo: this.undos.length, redo: this.redos.length };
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
    const top = this.undos.at(-1);
    this.dropRedo();
    if (
      !edit.chained &&
      key &&
      top?.kind === "project" &&
      top.key === key &&
      edit.at - top.at < UNDO_BURST_MS
    ) {
      this.undos[this.undos.length - 1] = { ...top, after: edit.after, at: edit.at };
      return this.changed();
    }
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
    const top = this.undos.at(-1);
    this.dropRedo();
    if (group && top?.kind === "blocks" && top.scriptId === scriptId && top.group === group) {
      const merged = both(top.did, did);
      if (merged === top.did) return;
      this.undos[this.undos.length - 1] = { ...top, did: merged };
      return this.changed();
    }
    this.add({ kind: "blocks", scriptId, group, ...(did && { did }) });
  }

  /** Pops the next step to undo (with any chained to it), top first, and moves it to redo. */
  takeUndo(): HistoryEntry<P>[] {
    const taken: HistoryEntry<P>[] = [];
    for (;;) {
      const entry = this.undos.pop();
      if (!entry) break;
      taken.push(entry);
      if (!entry.chained) break;
    }
    for (const entry of taken) this.redos.push(entry);
    if (taken.length) this.changed();
    return taken;
  }

  /** Pops the next step to redo, oldest first, and moves it back to undo. */
  takeRedo(): HistoryEntry<P>[] {
    const taken: HistoryEntry<P>[] = [];
    const first = this.redos.pop();
    if (!first) return taken;
    taken.push(first);
    while (this.redos.at(-1)?.chained) taken.push(this.redos.pop()!);
    for (const entry of taken) this.undos.push(entry);
    this.changed();
    return taken;
  }

  /** Forgets a step that can't be applied anymore, wherever it is. */
  discard(entry: HistoryEntry<P>) {
    this.undos = this.undos.filter((e) => e !== entry);
    this.redos = this.redos.filter((e) => e !== entry);
    this.changed();
  }

  /** Forgets every step that matches. */
  forget(match: (entry: HistoryEntry<P>) => boolean) {
    this.undos = this.undos.filter((e) => !match(e));
    this.redos = this.redos.filter((e) => !match(e));
    this.changed();
  }

  clear() {
    this.undos = [];
    this.redos = [];
    this.changed();
  }

  /** Both stacks, oldest first. */
  stacks() {
    return { undo: [...this.undos], redo: [...this.redos] };
  }

  restore(stacks: { undo: HistoryEntry<P>[]; redo: HistoryEntry<P>[] }) {
    this.undos = stacks.undo.slice(-this.limit);
    this.redos = [...stacks.redo];
    this.changed();
  }

  private add(entry: HistoryEntry<P>) {
    this.undos.push(entry);
    if (this.undos.length > this.limit) this.undos.splice(0, this.undos.length - this.limit);
    this.changed();
  }

  private dropRedo() {
    if (!this.redos.length) return;
    this.redos = [];
    this.onRedoDropped?.();
  }
}

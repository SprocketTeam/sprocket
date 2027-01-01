import { createUndoStack } from "@ui-sdk/core";

/** An edit in the history. A chained one is undone and redone with the edit under it. */
export interface UndoEdit {
  chained?: boolean;
}

export interface UndoSteps<Edit> {
  done: Edit[][];
  undone: Edit[][];
}

const grouped = <Edit extends UndoEdit>(edits: Edit[]) => {
  const steps: Edit[][] = [];
  for (const edit of edits)
    if (edit.chained && steps.length) steps.at(-1)!.push(edit);
    else steps.push([edit]);
  return steps;
};

/**
 * ui-sdk's undo stack for edits instead of snapshots: each entry is one step, which is an edit
 * and the ones chained to it. It can list its steps, change the last edit, and forget some.
 */
export class UndoHistory<Edit extends UndoEdit> {
  /** Called when a new edit drops steps that could have been redone. */
  onRedoDropped?: () => void;

  private filling = false;
  /** The edit that the next redo was chained to is gone, so it joins the step it lands on. */
  private loose = false;
  private top: Edit[] = [];
  private stack = createUndoStack(this.top, () => ({
    limit: this.filling ? Infinity : this.limit,
  }));
  private listeners = new Set<() => void>();
  private shown?: UndoSteps<Edit>;

  constructor(private limit = 100) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** What each undo and redo takes, oldest first. */
  steps = (): UndoSteps<Edit> => (this.shown ??= this.read());

  canUndo = () => this.stack.canUndo();
  canRedo = () => this.stack.canRedo();

  peekUndo(): Edit | undefined {
    return this.canUndo() ? this.top.at(-1) : undefined;
  }

  peekRedo(): Edit | undefined {
    const next = this.stack.redo();
    if (next) this.stack.undo();
    return next?.[0];
  }

  get size() {
    const { undo, redo } = this.stacks();
    return { undo: undo.length, redo: redo.length };
  }

  /** Adds an edit. `joined` takes the place of the last one, for edits that are one step. */
  protected add(edit: Edit, joined = false) {
    const dropped = this.canRedo();
    const step =
      this.canUndo() && (joined || edit.chained)
        ? [...(joined ? this.top.slice(0, -1) : this.top), edit]
        : [edit];
    if (joined || step.length > 1) this.stack.undo();
    this.record(step);
    if (dropped) this.onRedoDropped?.();
    this.changed();
  }

  /** Takes the next step to undo, newest edit first. */
  takeUndo(): Edit[] {
    const step = this.top;
    const under = this.stack.undo();
    if (!under) return [];
    this.top = under;
    this.changed();
    return step.toReversed();
  }

  /** Takes the next step to redo, oldest edit first. */
  takeRedo(): Edit[] {
    const step = this.stack.redo();
    if (!step) return [];
    this.top = step;
    this.changed();
    return [...step];
  }

  /** Forgets an edit that can't be applied anymore, wherever it is. */
  discard(edit: Edit) {
    this.forget((other) => other === edit);
  }

  forget(match: (edit: Edit) => boolean) {
    const { undo, redo } = this.stacks();
    this.fill({ undo: undo.filter((e) => !match(e)), redo: redo.filter((e) => !match(e)) });
    this.changed();
  }

  clear() {
    this.fill({ undo: [], redo: [] });
    this.changed();
  }

  /** Every edit: `undo` with the newest last, and `redo` with the next one last. */
  stacks() {
    const { done, undone } = this.steps();
    return { undo: done.flat(), redo: undone.flat().reverse() };
  }

  restore(stacks: { undo: Edit[]; redo: Edit[] }) {
    this.fill(stacks);
    this.changed();
  }

  private record(step: Edit[]) {
    this.stack.record(step);
    this.top = step;
  }

  private read(): UndoSteps<Edit> {
    const all: Edit[][] = [];
    this.stack.map((step) => {
      all.push(step);
      return step;
    });
    // The first entry is where the history starts, not a step.
    const at = all.indexOf(this.top) + 1;
    return { done: all.slice(1, at), undone: all.slice(at) };
  }

  private fill({ undo, redo }: { undo: Edit[]; redo: Edit[] }) {
    const undone = grouped(redo.toReversed());
    this.loose = !!undone[0]?.[0]!.chained;
    this.top = [];
    this.stack.reset(this.top);
    this.filling = true;
    for (const step of [...grouped(undo).slice(-this.limit), ...undone]) this.record(step);
    this.filling = false;
    for (const _ of undone) this.top = this.stack.undo()!;
  }

  private changed() {
    this.shown = undefined;
    if (this.loose) {
      this.fill(this.stacks());
      this.shown = undefined;
    }
    for (const listener of Array.from(this.listeners))
      try {
        listener();
      } catch (error) {
        // One that throws must not stop the rest.
        reportError(error);
      }
  }
}

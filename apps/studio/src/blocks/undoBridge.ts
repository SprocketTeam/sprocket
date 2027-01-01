import * as Blockly from "blockly/core";
import type { BlocksEdit, HistoryEntry } from "../project/history.ts";
import { findScript } from "../project/model.ts";
import { store } from "../project/store.ts";
import { blocksHost } from "./host.ts";
import { kept } from "../hot.ts";

type Direction = "undo" | "redo";
type Stacks = { undo: Blockly.Events.Abstract[]; redo: Blockly.Events.Abstract[] };

interface Canvas {
  workspace: Blockly.WorkspaceSvg;
  /** Saves the canvas to the project now, instead of after its usual wait. */
  read: () => void;
}

type StacksJson = {
  undo: Blockly.Events.AbstractEventJson[];
  redo: Blockly.Events.AbstractEventJson[];
};

// A hot update runs this module again while importers keep the old exports, so both share this.
const shared = kept(import.meta.hot, "shared", () => ({
  canvases: new Map<string, Canvas>(),
  // A closed script's Blockly history, kept so its steps still work when it opens again.
  stashed: new Map<string, Stacks>(),
  replayed: new WeakSet<Blockly.WorkspaceSvg>(),
  // Stacks kept across a page reload in development, put back when their canvas opens.
  keptStacks: new Map<string, StacksJson>(),
  loadWaiters: new Map<string, Set<() => void>>(),
  queue: Promise.resolve() as Promise<void>,
  lastKeyAt: 0,
}));

const { canvases, stashed, replayed, keptStacks, loadWaiters } = shared;

const visible = (workspace: Blockly.WorkspaceSvg) =>
  workspace.getParentSvg().getBoundingClientRect().width > 0;

const DID: Partial<Record<string, BlocksEdit>> = {
  [Blockly.Events.BLOCK_CREATE]: "added",
  [Blockly.Events.BLOCK_DELETE]: "deleted",
  [Blockly.Events.BLOCK_MOVE]: "moved",
};

/** Puts a script's canvas in the history: its edits become steps, and its steps replay there. */
export function attachCanvas(
  scriptId: string,
  workspace: Blockly.WorkspaceSvg,
  read: () => void,
): () => void {
  const saved = stashed.get(scriptId);
  if (saved) {
    stashed.delete(scriptId);
    for (const event of [...saved.undo, ...saved.redo]) event.workspaceId = workspace.id;
    workspace.getUndoStack().push(...saved.undo);
    workspace.getRedoStack().push(...saved.redo);
  }
  const kept = keptStacks.get(scriptId);
  if (kept) {
    keptStacks.delete(scriptId);
    pushKept(workspace, kept);
  }
  canvases.set(scriptId, { workspace, read });
  // Blockly has already put the event on its own stack; a step is one of its undo groups.
  const listener = (event: Blockly.Events.Abstract) => {
    if (!event.recordUndo) return;
    const stack = workspace.getUndoStack();
    const previous = stack[stack.length - 2];
    const did = DID[event.type];
    // Within a group, only a block coming or going changes what the step is called.
    if (event.group && previous?.group === event.group && did !== "added" && did !== "deleted")
      return;
    store.history.pushBlocks(scriptId, event.group, did ?? "edited");
  };
  workspace.addChangeListener(listener);
  return () => {
    workspace.removeChangeListener(listener);
    if (canvases.get(scriptId)?.workspace !== workspace) return;
    canvases.delete(scriptId);
    stashed.set(scriptId, {
      undo: [...workspace.getUndoStack()],
      redo: [...workspace.getRedoStack()],
    });
  };
}

function pushKept(workspace: Blockly.WorkspaceSvg, kept: StacksJson) {
  const revive = (list: Blockly.Events.AbstractEventJson[]) =>
    list.flatMap((json) => {
      try {
        return [Blockly.Events.fromJson(json, workspace)];
      } catch {
        return [];
      }
    });
  workspace.getUndoStack().unshift(...revive(kept.undo));
  workspace.getRedoStack().unshift(...revive(kept.redo));
}

/** Every script's Blockly undo and redo, open or closed, as JSON. */
export function blockStacksJson(): Record<string, StacksJson> {
  const json = (list: Blockly.Events.Abstract[]) => list.map((event) => event.toJson());
  const all: Record<string, StacksJson> = Object.fromEntries(keptStacks);
  for (const [id, stacks] of stashed)
    all[id] = { undo: json(stacks.undo), redo: json(stacks.redo) };
  for (const [id, { workspace }] of canvases)
    all[id] = { undo: json(workspace.getUndoStack()), redo: json(workspace.getRedoStack()) };
  return all;
}

/** Puts back stacks from `blockStacksJson`; a canvas not open yet gets them when it opens. */
export function restoreBlockStacks(all: Record<string, StacksJson>) {
  for (const [id, stacks] of Object.entries(all)) {
    const canvas = canvases.get(id);
    if (canvas) pushKept(canvas.workspace, stacks);
    else keptStacks.set(id, stacks);
  }
}

/** The canvas loaded its script again; a step waiting on that can go ahead. */
export function canvasLoaded(scriptId: string) {
  const waiters = loadWaiters.get(scriptId);
  loadWaiters.delete(scriptId);
  for (const done of waiters ?? []) done();
}

/** True once after a step replayed on this canvas, so reading it back isn't a new edit. */
export function takeReplayed(workspace: Blockly.WorkspaceSvg) {
  return replayed.delete(workspace);
}

export const canUndo = () => store.history.canUndo();
export const canRedo = () => store.history.canRedo();

export function undo() {
  enqueue("undo");
}

export function redo() {
  enqueue("redo");
}

/** From a menu: a key that both the page and a native menu saw is one step, not two. */
export function undoFromMenu(direction: Direction) {
  if (performance.now() - shared.lastKeyAt < 100) return;
  enqueue(direction);
}

/** Undoes or redoes until `entry` is the last step done; without one, undoes everything. */
export function stepTo(entry: HistoryEntry | undefined) {
  shared.queue = shared.queue
    .then(async () => {
      const { history } = store;
      const reached = () => {
        const last = history.steps().done.at(-1);
        return entry ? !!last?.includes(entry) : !last;
      };
      while (!reached()) {
        const back = !entry || history.stacks().undo.includes(entry);
        if (!back && !history.stacks().redo.includes(entry)) return;
        await step(back ? "undo" : "redo");
      }
    })
    .catch((error: unknown) => console.error(error));
}

function enqueue(direction: Direction) {
  shared.queue = shared.queue
    .then(() => step(direction))
    .catch((error: unknown) => console.error(error));
}

async function step(direction: Direction) {
  for (;;) {
    const batch = direction === "undo" ? store.history.takeUndo() : store.history.takeRedo();
    if (!batch.length) return;
    let applied = false;
    for (const [i, entry] of batch.entries()) {
      if (entry.kind === "project") {
        const changed = store.applyHistory(entry, direction);
        applied = true;
        const next = batch[i + 1];
        if (next?.kind === "blocks" && changed.includes(next.scriptId))
          await reloaded(next.scriptId);
      } else if (await replay(entry, direction)) applied = true;
      else store.history.discard(entry);
    }
    if (applied) return;
  }
}

function stackOf(scriptId: string, direction: Direction) {
  const canvas = canvases.get(scriptId);
  if (canvas)
    return direction === "undo" ? canvas.workspace.getUndoStack() : canvas.workspace.getRedoStack();
  return stashed.get(scriptId)?.[direction];
}

async function replay(entry: HistoryEntry & { kind: "blocks" }, direction: Direction) {
  const { scriptId } = entry;
  if (!findScript(store.state.project, scriptId)) return false;
  const events = stackOf(scriptId, direction);
  if (!events?.length) return false;
  let canvas = canvases.get(scriptId);
  if (!canvas || !visible(canvas.workspace)) {
    const blockId = (events.at(-1) as Blockly.Events.BlockBase).blockId;
    blocksHost.openScript?.(scriptId);
    if (blockId) store.reveal(scriptId, blockId);
    canvas = await shown(scriptId);
    if (!canvas) return false;
  }
  const { workspace, read } = canvas;
  const stack = direction === "undo" ? workspace.getUndoStack() : workspace.getRedoStack();
  if (!stack.length) return false;
  replayed.add(workspace);
  try {
    workspace.undo(direction === "redo");
  } catch (error) {
    replayed.delete(workspace);
    console.error(error);
    return false;
  }
  read();
  return true;
}

function shown(scriptId: string, timeout = 1500): Promise<Canvas | undefined> {
  const start = performance.now();
  return new Promise((resolve) => {
    const check = () => {
      const canvas = canvases.get(scriptId);
      if (canvas && visible(canvas.workspace)) return resolve(canvas);
      if (performance.now() - start > timeout) return resolve(undefined);
      requestAnimationFrame(check);
    };
    check();
  });
}

function reloaded(scriptId: string, timeout = 1000): Promise<void> {
  if (!canvases.has(scriptId)) return Promise.resolve();
  return new Promise((resolve) => {
    const waiters = loadWaiters.get(scriptId) ?? new Set();
    loadWaiters.set(scriptId, waiters);
    const done = () => {
      clearTimeout(timer);
      waiters.delete(done);
      resolve();
    };
    const timer = setTimeout(done, timeout);
    waiters.add(done);
  });
}

// Text fields keep their own undo.
function typing(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLSelectElement) return true;
  if (!(target instanceof HTMLInputElement)) return false;
  return !["button", "checkbox", "radio", "range", "color", "file", "submit", "reset"].includes(
    target.type,
  );
}

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

function onKeyDown(e: KeyboardEvent) {
  if (e.defaultPrevented || e.altKey || !(isMac() ? e.metaKey : e.ctrlKey)) return;
  const key = e.key.toLowerCase();
  const direction: Direction | null =
    key === "z" ? (e.shiftKey ? "redo" : "undo") : key === "y" && !isMac() ? "redo" : null;
  if (!direction || typing(e.target)) return;
  // Before Blockly's own keys, which would undo only the canvas.
  e.preventDefault();
  e.stopPropagation();
  shared.lastKeyAt = performance.now();
  enqueue(direction);
}

function install() {
  window.addEventListener("keydown", onKeyDown, { capture: true });
  const stopReset = store.onHistoryReset(() => {
    stashed.clear();
    keptStacks.clear();
    for (const { workspace } of canvases.values()) workspace.clearUndo();
  });
  store.history.onRedoDropped = () => {
    for (const { workspace } of canvases.values()) workspace.getRedoStack().length = 0;
    for (const stacks of stashed.values()) stacks.redo.length = 0;
    for (const stacks of keptStacks.values()) stacks.redo.length = 0;
  };

  const { registry } = Blockly.ShortcutRegistry;
  const { names } = Blockly.ShortcutItems;
  for (const [name, direction] of [
    [names.UNDO, "undo"],
    [names.REDO, "redo"],
  ] as const) {
    const item = registry.getRegistry()[name];
    if (!item) continue;
    registry.unregister(name);
    registry.register({
      ...item,
      callback: (_workspace, e) => {
        e.preventDefault();
        enqueue(direction);
        return true;
      },
    });
  }

  const menu = Blockly.ContextMenuRegistry.registry;
  for (const [id, direction] of [
    ["undoWorkspace", "undo"],
    ["redoWorkspace", "redo"],
  ] as const) {
    const item = menu.getItem(id);
    if (!item || item.separator) continue;
    item.preconditionFn = () =>
      (direction === "undo" ? canUndo() : canRedo()) ? "enabled" : "disabled";
    item.callback = () => enqueue(direction);
  }

  import.meta.hot?.dispose(() => {
    window.removeEventListener("keydown", onKeyDown, { capture: true });
    stopReset();
  });
}

if (typeof window !== "undefined") install();
if (import.meta.hot) import.meta.hot.accept();

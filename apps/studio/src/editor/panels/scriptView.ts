import { viewLanguages } from "@sprocket/lang";
import { emit } from "../../listeners.ts";

export const BLOCKS = "blocks";
export const TYPESCRIPT = "typescript";

export interface ScriptView {
  id: string;
  name: string;
}

const CODE: ScriptView = { id: TYPESCRIPT, name: "Code" };

/** The script tab's switch: Blocks, and Code (TypeScript) when the workspace shows text. */
export function scriptViews(textAllowed: boolean): ScriptView[] {
  return [{ id: BLOCKS, name: "Blocks" }, ...(textAllowed ? [CODE] : [])];
}

/** Every view a script can show, the read-only ones (Python) from the block menu's View as. */
export function allViews(textAllowed: boolean): ScriptView[] {
  const others = textAllowed
    ? viewLanguages()
        .filter((l) => l.id !== TYPESCRIPT)
        .map(({ id, name }) => ({ id, name }))
    : [];
  return [...scriptViews(textAllowed), ...others];
}

export function pickView(wanted: string | undefined, views: ScriptView[]): string {
  return wanted && views.some((v) => v.id === wanted) ? wanted : BLOCKS;
}

export function nextView(current: string | undefined, views: ScriptView[]): string {
  const at = views.findIndex((v) => v.id === pickView(current, views));
  return views[(at + 1) % views.length]!.id;
}

const KEY = "sprocket:script-view";

/** The view a script written in blocks opens in: the one picked last. */
export function lastScriptView(): string {
  try {
    return localStorage.getItem(KEY) ?? BLOCKS;
  } catch {
    return BLOCKS;
  }
}

export function rememberScriptView(view: string) {
  // The read-only views are for one look.
  if (view !== BLOCKS && view !== TYPESCRIPT) return;
  try {
    localStorage.setItem(KEY, view);
  } catch {
    // Only a default for new tabs.
  }
}

/** A script opens as what it's written in: Code or Blocks. */
export const viewOf = (script: { code?: true } | undefined) => (script?.code ? TYPESCRIPT : BLOCKS);

// Debugger reveals follow the pause in whichever view is showing; every other reveal needs the canvas.
const debuggerReveals = new Set<number>();

export function markDebuggerReveal(seq: number) {
  debuggerReveals.add(seq);
}

export function revealShowsBlocks(
  reveal: { scriptId: string; seq: number } | null | undefined,
  scriptId: string,
): boolean {
  return reveal?.scriptId === scriptId && !debuggerReveals.has(reveal.seq);
}

export interface LineReveal {
  scriptId: string;
  line: number;
  start: number;
  end: number;
}

// Search matches are in the printed TypeScript, so a TypeScript tab goes to the text itself.
let lineReveal: LineReveal | null = null;
const lineRevealListeners = new Set<() => void>();

export function revealLine(next: LineReveal) {
  lineReveal = next;
  emit(lineRevealListeners);
}

export function takeLineReveal(scriptId: string): LineReveal | null {
  if (lineReveal?.scriptId !== scriptId) return null;
  const taken = lineReveal;
  lineReveal = null;
  return taken;
}

export function onLineReveal(listener: () => void) {
  lineRevealListeners.add(listener);
  return () => void lineRevealListeners.delete(listener);
}

/** Runs once the tab that was just shown has laid out and taken focus, so focusing in it sticks. */
export function afterShown(run: () => void) {
  requestAnimationFrame(() => requestAnimationFrame(run));
}

// Opening a script tab focuses its canvas or text view; a lazy view takes the focus once it mounts.
const editorFocus = new Map<string, () => void>();
let pendingFocus: string | null = null;

export function registerEditorFocus(key: string, focus: () => void) {
  editorFocus.set(key, focus);
  if (pendingFocus === key) {
    pendingFocus = null;
    afterShown(() => editorFocus.get(key)?.());
  }
  return () => {
    if (editorFocus.get(key) === focus) editorFocus.delete(key);
  };
}

export function focusEditor(key: string) {
  // Looked up when it runs: the view may have mounted again in between.
  const focus = editorFocus.get(key);
  pendingFocus = focus ? null : key;
  if (focus) afterShown(() => editorFocus.get(key)?.());
}

// A text view says which block its caret is on, for "View in Blocks".
const caretBlocks = new Map<string, () => string | undefined>();

export function registerCaretBlock(scriptId: string, find: () => string | undefined) {
  caretBlocks.set(scriptId, find);
  return () => {
    if (caretBlocks.get(scriptId) === find) caretBlocks.delete(scriptId);
  };
}

export const caretBlock = (scriptId: string) => caretBlocks.get(scriptId)?.();

// A block a text view should scroll to and select once its code is laid out.
let blockLineReveal: { scriptId: string; blockId: string } | null = null;

export function revealBlockLine(scriptId: string, blockId: string) {
  blockLineReveal = { scriptId, blockId };
  emit(lineRevealListeners);
}

export const blockLineWaits = (scriptId: string) => blockLineReveal?.scriptId === scriptId;

export function takeBlockLineReveal(scriptId: string): string | null {
  if (blockLineReveal?.scriptId !== scriptId) return null;
  const { blockId } = blockLineReveal;
  blockLineReveal = null;
  return blockId;
}

import type { createConnect } from "@ui-sdk/core";

export type HostContext<State extends object> = Parameters<typeof createConnect<State>>[0];

/**
 * What a ui-sdk behavior needs to run without a component around it: state it reads and writes,
 * and an end. `write` sees each change first and can replace it.
 */
export function createHost<State extends object>(
  initial: State,
  write: (patch: Partial<State>) => Partial<State> = (patch) => patch,
  /** The elements that a behavior looks for by slot. */
  parts: () => { slot: string; key: string; el: HTMLElement }[] = () => [],
) {
  let state = initial;
  const listeners = new Set<() => void>();
  const cleanups: (() => void)[] = [];
  const set = (patch: Partial<State>) => {
    state = { ...state, ...write(patch) };
    listeners.forEach((listener) => listener());
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return {
    context: {
      store: { get: () => state, set, subscribe },
      onDestroy: (cleanup: () => void) => void cleanups.push(cleanup),
      parts,
      // Behaviors take a primitive's whole context, but outside one they use only these.
    } as unknown as HostContext<State>,
    get: () => state,
    set,
    subscribe,
    /** Lets go of whatever the behaviors follow. They can be used again after. */
    release: () => cleanups.forEach((cleanup) => cleanup()),
  };
}

/** The keys that change what a drag does. */
export interface Held {
  shift: boolean;
  alt: boolean;
  /** Cmd or Ctrl. */
  mod: boolean;
}

export const heldOf = (e: {
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
}): Held => ({ shift: e.shiftKey, alt: e.altKey, mod: e.metaKey || e.ctrlKey });

/** How a press ended. `moved` is false for one that stayed a click. */
export interface DragEnd {
  canceled: boolean;
  moved: boolean;
}

const MODIFIERS = new Set(["Shift", "Alt", "Meta", "Control"]);

/**
 * What ui-sdk's drags leave out: a press that stayed a click ends too, and pressing or letting go
 * of Shift, Alt, Cmd, or Ctrl counts as a move, with the pointer where it was.
 */
export function watchPress(
  down: PointerEvent,
  { onHeld, onEnd }: { onHeld?: () => void; onEnd: (end: DragEnd) => void },
) {
  const doc = (down.target as Node | null)?.ownerDocument ?? document;
  const view = doc.defaultView ?? window;
  let held = heldOf(down);
  let at = { x: down.clientX, y: down.clientY };
  let began = false;
  let over = false;
  const listening = new AbortController();
  const { signal } = listening;
  const finish = (end: DragEnd) => {
    if (over) return;
    over = true;
    listening.abort();
    onEnd(end);
  };
  const point = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return;
    held = heldOf(e);
    at = { x: e.clientX, y: e.clientY };
  };
  const key = (e: KeyboardEvent) => {
    if (!began || !MODIFIERS.has(e.key)) return;
    // Alt alone opens the menu on Windows.
    e.preventDefault();
    held = heldOf(e);
    onHeld?.();
  };
  doc.addEventListener("pointermove", point, { capture: true, signal });
  doc.addEventListener(
    "pointerup",
    (e) => e.pointerId === down.pointerId && !began && finish({ canceled: false, moved: false }),
    { signal },
  );
  doc.addEventListener(
    "pointercancel",
    (e) => e.pointerId === down.pointerId && !began && finish({ canceled: true, moved: false }),
    { signal },
  );
  view.addEventListener("keydown", key, { capture: true, signal });
  view.addEventListener("keyup", key, { capture: true, signal });
  return {
    held: () => held,
    at: () => at,
    begin: () => void (began = true),
    finish,
  };
}

/** Whether the event that ended a drag let go, and didn't cancel it. */
export const letGo = (e: Event) =>
  e.type === "pointerup" ||
  (e.type === "pointermove" &&
    (e as PointerEvent).pointerType === "mouse" &&
    (e as PointerEvent).buttons === 0);

export interface Drag {
  /** Ends it as Escape does. */
  cancel: () => void;
}

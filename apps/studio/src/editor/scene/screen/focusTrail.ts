import { kept } from "../../../hot.ts";
import { currentSurfaces } from "../../shell/surfaces.ts";

// Where the focus goes back to when a popup closes, so no script has to say it. A control that hides,
// or that a script moves the focus off, is remembered until the focus has nowhere else to be.

export interface Control {
  key: string;
  el: HTMLElement;
  /** Clicked, not reached with the keyboard: the arrows and Space still play the game. */
  pointed: boolean;
}

const MOST = 30;
/** A menu that comes back with the popup's end gets the focus. One that comes later doesn't take it. */
const TOGETHER_MS = 1000;

const state = kept(import.meta.hot, "focusTrail", () => ({
  shown: new Set<Control>(),
  trail: [] as { key: string; pointed: boolean }[],
  lost: -Infinity,
}));

export const forgetFocus = () => {
  state.trail = [];
  state.lost = -Infinity;
};

export function rememberFocus({ key, pointed }: Pick<Control, "key" | "pointed">) {
  state.trail = [...state.trail.filter((past) => past.key !== key), { key, pointed }].slice(-MOST);
}

/** A script is about to move the focus off this element. */
export function rememberElement(el: Element) {
  for (const control of state.shown) if (control.el === el) rememberFocus(control);
}

export function controlShown(control: Control) {
  state.shown.add(control);
  if (performance.now() - state.lost < TOGETHER_MS) recoverSoon();
  return () => void state.shown.delete(control);
}

export function focusLost(control: Control) {
  rememberFocus(control);
  state.lost = performance.now();
  recoverSoon();
}

// After every control has shown or gone, and after a script's grabFocus.
const recoverSoon = () => setTimeout(recoverFocus);

const usable = (el: HTMLElement) =>
  el.isConnected && !el.matches(":disabled") && el.getClientRects().length > 0;

export function recoverFocus() {
  for (let i = state.trail.length - 1; i >= 0; i--) {
    const past = state.trail[i]!;
    const back = [...state.shown].find(({ key, el }) => key === past.key && usable(el));
    if (!back) continue;
    const doc = back.el.ownerDocument;
    const now = doc.activeElement;
    const surface = currentSurfaces().find((s) => s.contains(back.el));
    // Something else has the focus: another control, or the studio around the game.
    if (now && now !== doc.body && (now.matches("[data-focusable]") || !surface?.contains(now)))
      return;
    const dialogs = surface?.querySelectorAll("[data-dialog-open]");
    const dialog = dialogs?.[dialogs.length - 1];
    if (dialog && !dialog.contains(back.el)) continue;
    state.trail = state.trail.slice(0, i);
    back.el.focus({ preventScroll: true });
    back.pointed = past.pointed;
    return;
  }
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const WAYS = {
  ArrowRight: { x: 1, y: 0 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowDown: { x: 0, y: 1 },
  ArrowUp: { x: 0, y: -1 },
};
export type ArrowKey = keyof typeof WAYS;
export const isArrow = (key: string): key is ArrowKey => key in WAYS;

/**
 * Which box an arrow goes to: the nearest that way, and one in the same row or column before one
 * that isn't. From the last one it goes round to the first in line. -1 when there's none.
 */
export function boxBeside(from: Box, boxes: readonly Box[], key: ArrowKey): number {
  const { x, y } = WAYS[key];
  const middle = (b: Box) => ({ x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 });
  const start = middle(from);
  const inLine = (b: Box) =>
    x ? b.top < from.bottom && b.bottom > from.top : b.left < from.right && b.right > from.left;
  let [best, nearest] = [-1, Infinity];
  let [round, farthest] = [-1, 0];
  boxes.forEach((box, i) => {
    const at = middle(box);
    const along = (at.x - start.x) * x + (at.y - start.y) * y;
    const across = Math.abs((at.x - start.x) * y) + Math.abs((at.y - start.y) * x);
    if (along > 1) {
      const far = along + (inLine(box) ? 0 : 2 * across);
      if (far < nearest) [best, nearest] = [i, far];
    } else if (inLine(box) && -along > farthest) [round, farthest] = [i, -along];
  });
  return best >= 0 ? best : round;
}

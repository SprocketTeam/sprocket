import { createRequest } from "../../extensions/requests.ts";
import { store } from "../../project/store.ts";
import { selectionOf } from "./groupEdit.ts";
import { inLiveGroup } from "./liveGroup.ts";
import { currentSelection, NO_SELECTION, nodeSelection, toggleNode } from "./nodeSelection.ts";
import { type Hit, nextBelow, topPick } from "./pickOrder.ts";

// Presses in the editor go to the node they're meant for, not just the top element: unpickable
// nodes never take one, see-through ones give way, and Option goes one node deeper each time.
// Dragging moves the selected node even under others; a click there picks the one on top.
// Shift-click adds a node to the picked ones or takes it out; Shift-dragging still drags.

interface DrawnHit extends Hit {
  name: string;
  el: Element;
}

interface Chip {
  text: string;
  x: number;
  y: number;
  seq: number;
}

export const chip = createRequest<Chip | null>(null);
const STILL = 3;
let routed: DrawnHit | null = null;
let rerouting = false;
// The press already toggled its node, so the click after it does nothing.
let toggled = false;

const unpickable = (el: Element) => !!el.closest("[data-unpickable]");

// The node an element is drawn as part of; null for empty space and a node's handles.
function hitOf(el: Element, named = selectionOf): DrawnHit | null {
  const body = el.closest("[data-pick], [data-node]");
  if (!body || body.matches("[data-node-2d]")) return null;
  const node = body.closest("[data-node]");
  const id = node?.getAttribute("data-node");
  if (!node || !id) return null;
  return { id: named(id), name: node.getAttribute("data-name") ?? "", el: body };
}

function invisible(el: Element, stage: Element) {
  for (let at: Element | null = el; at && at !== stage; at = at.parentElement)
    if (getComputedStyle(at).opacity === "0") return true;
  return false;
}

// A layout with nothing of its own to see, like the box a HUD's labels sit in.
function clear(el: Element) {
  if (el.matches("[data-pick]") || !el.querySelector("[data-node]")) return false;
  const css = getComputedStyle(el);
  return (
    /^(transparent|rgba\(.*, 0\))$/.test(css.backgroundColor) &&
    css.backgroundImage === "none" &&
    css.boxShadow === "none" &&
    css.borderTopWidth === "0px"
  );
}

/** Every node under a point that takes presses, top first, with the invisible ones after the rest. */
function nodesAt(stage: Element, x: number, y: number, named = selectionOf): DrawnHit[] {
  const hits: DrawnHit[] = [];
  for (const el of stage.ownerDocument.elementsFromPoint(x, y)) {
    if (!stage.contains(el) || unpickable(el)) continue;
    const hit = hitOf(el, named);
    if (!hit || hits.some((h) => h.id === hit.id)) continue;
    hit.hidden = invisible(hit.el, stage);
    hit.clear = clear(hit.el);
    hit.holds = (id) => hits.some((h) => h.id === id && hit.el.contains(h.el));
    hits.push(hit);
  }
  return [...hits.filter((h) => !h.hidden), ...hits.filter((h) => h.hidden)];
}

/** The node a click at a point selects, for the page editor's hover outline. */
export function pickedAt(stage: Element, x: number, y: number, selectedId: string, deeper = false) {
  const stack = nodesAt(stage, x, y);
  return (deeper ? nextBelow(stack, selectedId) : topPick(stack, selectedId))?.id ?? null;
}

/** The node the game draws at a point, even one inside a placed scene, for Pick Node. */
export const nodeUnder = (stage: Element, x: number, y: number) =>
  topPick(
    nodesAt(stage, x, y, (id) => id),
    "",
  );

function nameChip(pick: { id: string; name: string }, stack: Hit[], x: number, y: number) {
  const place = stack.findIndex((h) => h.id === pick.id) + 1;
  const text = stack.length > 1 ? `${pick.name} (${place} of ${stack.length})` : pick.name;
  chip.set({ text, x, y, seq: (chip.get()?.seq ?? 0) + 1 });
}

// Runs once the press is let go, if it was a click and not a drag.
function whenClicked(e: React.PointerEvent, run: () => void) {
  const { clientX, clientY, pointerId } = e;
  const done = (up: PointerEvent) => {
    if (up.pointerId !== pointerId) return;
    window.removeEventListener("pointerup", done, true);
    window.removeEventListener("pointercancel", done, true);
    const still = Math.hypot(up.clientX - clientX, up.clientY - clientY) < STILL;
    if (up.type === "pointerup" && still) run();
  };
  window.addEventListener("pointerup", done, true);
  window.addEventListener("pointercancel", done, true);
}

/** The stage's capture-phase pointerdown while editing: hands the press to the node it's meant for. */
export function pressThrough(e: React.PointerEvent<HTMLElement>, selectedId: string) {
  if (rerouting) return;
  routed = null;
  toggled = false;
  const target = e.target as HTMLElement;
  if (e.button !== 0 || target.isContentEditable || inLiveGroup(target)) return;
  const stage = e.currentTarget;
  const { clientX: x, clientY: y } = e;
  const top = hitOf(target);
  // The press itself may select its node, so this is read first.
  const before = currentSelection(nodeSelection.get(), selectedId);
  const toggle = (id: string) => {
    toggled = true;
    toggleNode(before, id);
  };
  if (!top) {
    // The selected node's handles sit over its middle: Option-dragging one still drags it, but
    // an Option-click there goes deeper like anywhere else.
    if (e.altKey && target.closest("[data-node]"))
      whenClicked(e, () => {
        const stack = nodesAt(stage, x, y);
        const pick = nextBelow(stack, selectedId);
        if (!pick) return;
        store.select(pick.id);
        nameChip(pick, stack, x, y);
      });
    else if (e.shiftKey && target.closest("[data-node]"))
      whenClicked(e, () => {
        const pick = topPick(nodesAt(stage, x, y), selectedId);
        if (pick) toggle(pick.id);
      });
    return;
  }
  const stack = nodesAt(stage, x, y);
  const pick = e.altKey ? nextBelow(stack, selectedId) : topPick(stack, selectedId);
  // Nothing here takes the press, so it lands on the empty stage.
  if (!pick) {
    e.stopPropagation();
    e.preventDefault();
    routed = { id: "", name: "", el: stage };
    resend(stage, new PointerEvent("pointerdown", e.nativeEvent));
    return;
  }
  if (e.altKey) nameChip(pick, stack, x, y);
  routed = pick;
  const selected = stack.find((h) => h.id === selectedId);
  const grabbed = e.altKey ? pick : (selected ?? pick);
  if (!e.shiftKey && !before.ids.has(grabbed.id)) nodeSelection.set(NO_SELECTION);
  whenClicked(e, () => {
    if (e.shiftKey && !e.altKey) return toggle(pick.id);
    nodeSelection.set(NO_SELECTION);
    if (grabbed.id !== pick.id) store.select(pick.id);
  });
  if (grabbed.id === top.id) return;
  e.stopPropagation();
  e.preventDefault();
  resend(grabbed.el, new PointerEvent("pointerdown", e.nativeEvent));
}

/** The stage's capture-phase click and double-click: they follow the press to the same node. */
export function clickThrough(e: React.MouseEvent<HTMLElement>) {
  if (toggled) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  if (rerouting || !routed?.el.isConnected) return;
  if (hitOf(e.target as Element)?.id === routed.id) return;
  e.stopPropagation();
  resend(routed.el, new MouseEvent(e.nativeEvent.type, e.nativeEvent));
}

const CONTROL = "input, button, select, textarea, label, a[href]";

/** The stage's capture-phase mousedown while editing: game controls never react, so a press only selects. */
export function holdControls(e: React.MouseEvent<HTMLElement>) {
  const target = e.target as HTMLElement;
  if (e.button !== 0 || target.isContentEditable || inLiveGroup(target)) return;
  const control = target.closest(CONTROL);
  if (!control?.closest("[data-node]") || !e.currentTarget.contains(control)) return;
  e.preventDefault();
  e.currentTarget.focus({ preventScroll: true });
}

function resend(el: Element, event: Event) {
  rerouting = true;
  try {
    el.dispatchEvent(event);
  } finally {
    rerouting = false;
  }
}

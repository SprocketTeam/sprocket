import { presetSize } from "./dock/layout.ts";
import { AREAS } from "./dock/lookup.ts";

/** The size that dragging this border changes. */
export const sizeAlong = (sash: HTMLElement) =>
  sash.offsetWidth < sash.offsetHeight ? "width" : "height";

/**
 * Puts the border between two parts of a dock back: where the layout had it, or in the middle.
 * It drags the border there, so smallest sizes and saving work as they do by hand.
 */
export function resetSplit(sash: HTMLElement) {
  const split = sash.closest(".dv-split-view-container");
  const index = [...(sash.parentElement?.children ?? [])].indexOf(sash);
  const views = split?.querySelector(":scope > .dv-view-container")?.children;
  const before = views?.[index];
  const after = views?.[index + 1];
  if (!before || !after) return;
  const size = sizeAlong(sash);
  const panelsIn = (view: Element) =>
    AREAS()
      .flatMap((api) => api.groups)
      .filter((group) => view.contains(group.element))
      .flatMap((group) => group.panels.map((panel) => panel.id));
  const now = before.getBoundingClientRect()[size];
  const room = now + after.getBoundingClientRect()[size];
  const first = presetSize(panelsIn(before), size);
  const second = presetSize(panelsIn(after), size);
  const by = (first ?? (second === undefined ? room / 2 : room - second)) - now;
  const line = sash.getBoundingClientRect();
  const drag = (type: string, moved: number) =>
    new PointerEvent(type, {
      bubbles: true,
      clientX: line.x + (size === "width" ? moved : 0),
      clientY: line.y + (size === "height" ? moved : 0),
    });
  sash.dispatchEvent(drag("pointerdown", 0));
  sash.ownerDocument.dispatchEvent(drag("pointermove", by));
  sash.ownerDocument.dispatchEvent(drag("pointerup", by));
}

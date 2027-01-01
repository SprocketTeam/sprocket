import { carry, type CarryData } from "@sprocket/ui/lib/carry";
import { stackDragImage } from "../editor/panels/dragImage.ts";
import { state } from "../editor/shell/dock/state.ts";

const inSeveralWindows = () =>
  !!state.dock?.groups.some((group) => group.api.location.type === "popout");

/**
 * Lets an element be dragged to anything with `onDragOver` and `onDrop`. The browser's own drag
 * takes over where a pointer can't go: on touch, which needs a long press, and between windows.
 */
export function carryProps({
  fill,
  count = 1,
  axis,
  onStart,
  onEnd,
  disabled,
}: {
  fill: (data: Pick<CarryData, "setData" | "effectAllowed">) => void;
  /** How many things it brings, or a function for a list that changes often. */
  count?: number | (() => number);
  /** "y" for rows that only move up and down. */
  axis?: "y";
  onStart?: () => void;
  onEnd?: () => void;
  disabled?: boolean;
}) {
  const total = () => (typeof count === "function" ? count() : count);
  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      const el = e.currentTarget;
      el.draggable = false;
      if (disabled || e.button !== 0 || !(e.target instanceof Element)) return;
      if (!el.contains(e.target) || e.target.closest("input, textarea, button, a")) return;
      if (e.pointerType === "touch" || inSeveralWindows()) return void (el.draggable = true);
      carry(el, e.nativeEvent, { fill, count: total, axis, onStart, onEnd });
    },
    onDragStart: (e: React.DragEvent<HTMLElement>) => {
      e.stopPropagation();
      fill(e.dataTransfer);
      stackDragImage(e, total());
      // The browser takes the picture after this, so it can't be faded yet.
      setTimeout(() => onStart?.());
    },
    onDragEnd: onEnd,
  };
}

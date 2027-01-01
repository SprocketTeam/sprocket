import { bindDrag, bindDragPreview, createAutoScroll, dragThreshold } from "@ui-sdk/core";

/** What a carry brings, in the shape of the browser's own drags, so the same handlers take both. */
export type CarryData = Pick<
  DataTransfer,
  "setData" | "getData" | "types" | "dropEffect" | "effectAllowed"
> & { files: []; items: [] };

export interface CarryOptions {
  /** Puts in what the drag brings, by type. */
  fill: (data: Pick<DataTransfer, "setData" | "effectAllowed">) => void;
  /** How many things it brings, for the number on the copy. */
  count?: () => number;
  /** "y" keeps it in its column, for a list that only takes its own rows. */
  axis?: "y";
  onStart?: () => void;
  onEnd?: () => void;
}

/** Where the pointer is, and what is held. */
type At = Pick<
  PointerEvent,
  "clientX" | "clientY" | "screenX" | "screenY" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey"
>;

const WIDEST = 240;
// A pointer that rests still counts as over its target, so a closed row can open under it.
const REPEAT_MS = 100;

function carryData(): CarryData {
  const held = new Map<string, string>();
  return {
    dropEffect: "none",
    effectAllowed: "all",
    get types() {
      return [...held.keys()];
    },
    setData: (type, value) => void held.set(type, value),
    getData: (type) => held.get(type) ?? "",
    files: [],
    items: [],
  };
}

function send(
  type: string,
  target: Element,
  at: At,
  data: CarryData,
  relatedTarget: Element | null = null,
) {
  const view = target.ownerDocument.defaultView ?? window;
  const event = new view.MouseEvent(type, {
    bubbles: true,
    cancelable: type !== "dragleave" && type !== "dragend",
    composed: true,
    clientX: at.clientX,
    clientY: at.clientY,
    screenX: at.screenX,
    screenY: at.screenY,
    altKey: at.altKey,
    ctrlKey: at.ctrlKey,
    metaKey: at.metaKey,
    shiftKey: at.shiftKey,
    relatedTarget,
  });
  Object.defineProperty(event, "dataTransfer", { value: data });
  return !target.dispatchEvent(event);
}

const FIELD = 'input:not([type="checkbox"], [type="radio"], [type="range"]), textarea';

/** Text dropped on a field or an editor goes in where it was dropped, as in the browser's drags. */
const takesText = (target: Element, data: CarryData) =>
  data.types.includes("text/plain") &&
  (target.matches(`:is(${FIELD}):not(:disabled, :read-only)`) ||
    !!target.closest('[contenteditable]:not([contenteditable="false"])'));

function insertText(target: Element, text: string) {
  if (!(target instanceof HTMLElement)) return;
  target.focus();
  target.ownerDocument.execCommand("insertText", false, text);
}

/**
 * Drags an element's things with the pointer. A copy follows it, lists scroll at their edges, and
 * Escape puts everything back. Whatever takes the browser's `dragover` and `drop` takes this too.
 */
export function carry(el: HTMLElement, press: PointerEvent, options: CarryOptions) {
  const doc = el.ownerDocument;
  const view = doc.defaultView ?? window;
  const data = carryData();
  let over: Element | null = null;
  let accepted = false;
  let at: At = press;
  let preview: ReturnType<typeof bindDragPreview> | undefined;
  let repeat = 0;
  const scroll = createAutoScroll({ edge: 32, speed: 12, ignore: () => preview?.el });

  const hover = () => {
    const next = doc.elementFromPoint(at.clientX, at.clientY);
    if (next !== over) {
      const last = over;
      over = next;
      if (next) send("dragenter", next, at, data, last);
      if (last?.isConnected) send("dragleave", last, at, data, next);
    }
    data.dropEffect = "none" as DataTransfer["dropEffect"];
    accepted = !!next && (send("dragover", next, at, data) || takesText(next, data));
    doc.documentElement.dataset.carry = !accepted
      ? "none"
      : data.dropEffect === "copy"
        ? "copy"
        : "move";
  };

  const stop = bindDrag(el, press, {
    threshold: dragThreshold,
    cancelOnEscape: true,
    onStart: () => {
      options.fill(data);
      const count = options.count?.() ?? 1;
      const box = el.getBoundingClientRect();
      const width = Math.min(box.width, WIDEST);
      // A wide row is cut short, and stays under the pointer.
      const grabbed = Math.min(press.clientX, box.left + width - 16);
      preview = bindDragPreview(el, { x: grabbed, y: press.clientY });
      preview.el.style.width = `${width}px`;
      preview.el.dataset.carried = "";
      if (count > 1) preview.el.setAttribute("data-drag-count", String(count));
      repeat = view.setInterval(hover, REPEAT_MS);
      options.onStart?.();
    },
    onMove: ({ x: free, y, event }) => {
      const x = options.axis ? press.clientX : free;
      const { clientY, screenX, screenY, altKey, ctrlKey, metaKey, shiftKey } = event;
      at = { clientX: x, clientY, screenX, screenY, altKey, ctrlKey, metaKey, shiftKey };
      preview?.move(x, y);
      scroll.update(x, y);
      hover();
    },
    onEnd: (_event, canceled) => {
      if (!preview) return;
      const target = over;
      finish();
      if (target?.isConnected) {
        if (canceled || !accepted) send("dragleave", target, at, data);
        else if (!send("drop", target, at, data) && takesText(target, data))
          insertText(target, data.getData("text/plain"));
      }
      options.onEnd?.();
    },
  });

  function finish() {
    view.clearInterval(repeat);
    scroll.stop();
    preview?.remove();
    preview = undefined;
    delete doc.documentElement.dataset.carry;
  }
  return () => {
    stop();
    if (!preview) return;
    finish();
    options.onEnd?.();
  };
}

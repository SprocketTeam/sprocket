import { createContext, createElement, useContext, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

// Context menus and selects can show as system menus (desktop app). The menu's children render
// once into a hidden copy, whose rows say what they are; that copy is read into plain items.

export type NativeMenuNode =
  | {
      kind: "item";
      text: string;
      enabled: boolean;
      checked?: boolean;
      /** The shortcut as shown, like "⌘D" or "F2". */
      shortcut?: string;
      run: () => void;
    }
  | { kind: "separator" }
  | { kind: "label"; text: string }
  | { kind: "submenu"; text: string; enabled: boolean; items: NativeMenuNode[] };

export interface NativeMenus {
  contextMenus: boolean;
  selects: boolean;
  /** Shows a system menu at a point in the page. Resolves false when it couldn't. */
  popup: (items: NativeMenuNode[], at: { x: number; y: number }) => Promise<boolean>;
}

export const NativeMenusContext = createContext<NativeMenus | null>(null);

const CollectingContext = createContext(false);
/** True while rendering the hidden copy: parts render plain rows instead of the menu's. */
export const useCollecting = () => useContext(CollectingContext);

type Read = (items: NativeMenuNode[] | null) => void;
// `ask` numbers each open, so a click that lands while the last one is read gets its own read.
const ReadContext = createContext<{ read: Read; ask: number } | null>(null);

const actions = new WeakMap<Element, () => void>();

export type Slot =
  | "item"
  | "separator"
  | "label"
  | "group"
  | "sub"
  | "sub-trigger"
  | "menu"
  | "shortcut";

export function NativeRow({
  slot,
  run,
  disabled,
  checked,
  children,
}: {
  slot: Slot;
  run?: () => void;
  disabled?: boolean;
  checked?: boolean;
  children?: ReactNode;
}) {
  return createElement(slot === "shortcut" ? "span" : "div", {
    "data-native-slot": slot,
    "data-disabled": disabled ? "" : undefined,
    "data-checked": checked ? "" : undefined,
    ref: (el: HTMLElement | null) => {
      if (el && run) actions.set(el, run);
    },
    children,
  });
}

/** What handlers get from a system menu pick, which has no DOM event. */
export function pickEvent() {
  return new MouseEvent("click");
}

export function pickDetails(event: Event) {
  return {
    reason: "item-press",
    event,
    cancel() {},
    canceled: false,
    source: "mouse",
  } as never;
}

const INTERACTIVE = "input, textarea, select, button, a[href], [contenteditable], canvas, img";

function textOf(el: Element): string {
  let text = "";
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) text += node.textContent;
    else if (node instanceof Element && node.getAttribute("data-native-slot") !== "shortcut")
      text += textOf(node);
  }
  return text;
}

const clean = (text: string) => text.replace(/\s+/g, " ").trim();

// Null when something in the menu can't be a system menu row, like an input or a custom row.
function readMenu(container: Element): NativeMenuNode[] | null {
  const out: NativeMenuNode[] = [];
  for (const el of container.children) {
    const slot = el.getAttribute("data-native-slot");
    if (slot === "item") {
      const text = clean(textOf(el));
      if (!text || el.querySelector(INTERACTIVE)) return null;
      const run = actions.get(el);
      const shortcut = clean(el.querySelector("[data-native-slot=shortcut]")?.textContent ?? "");
      out.push({
        kind: "item",
        text,
        enabled: !el.hasAttribute("data-disabled") && !!run,
        checked: el.hasAttribute("data-checked") || undefined,
        shortcut: shortcut || undefined,
        run: run ?? (() => {}),
      });
    } else if (slot === "separator") {
      out.push({ kind: "separator" });
    } else if (slot === "label") {
      const text = clean(el.textContent ?? "");
      if (text) out.push({ kind: "label", text });
    } else if (slot === "sub") {
      const trigger = el.querySelector("[data-native-slot=sub-trigger]");
      const menu = el.querySelector("[data-native-slot=menu]");
      const text = trigger ? clean(textOf(trigger)) : "";
      const items = menu ? readMenu(menu) : [];
      if (!text || !items) return null;
      out.push({
        kind: "submenu",
        text,
        enabled: !trigger?.hasAttribute("data-disabled"),
        items,
      });
    } else if (el.querySelector("[data-native-slot]")) {
      // A group or a wrapper element: its rows join this menu.
      const items = readMenu(el);
      if (!items) return null;
      out.push(...items);
    } else if (
      clean(el.textContent ?? "") ||
      el.matches(INTERACTIVE) ||
      el.querySelector(INTERACTIVE)
    ) {
      return null;
    }
  }
  return out;
}

function Collector({
  children,
  onRead,
  container,
}: {
  children: ReactNode;
  onRead: Read;
  container: HTMLElement;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  useLayoutEffect(() => {
    if (done.current) return;
    done.current = true;
    onRead(ref.current ? readMenu(ref.current) : null);
  }, [onRead]);
  return createPortal(
    createElement(
      CollectingContext.Provider,
      { value: true },
      createElement("div", { ref, hidden: true, "aria-hidden": true, inert: true }, children),
    ),
    container,
  );
}

/** Rendered by a menu's content part: the hidden copy while its root is reading it. */
export function NativeCollector({
  children,
  container,
}: {
  children: ReactNode;
  container?: HTMLElement;
}) {
  const reading = useContext(ReadContext);
  if (!reading || typeof document === "undefined") return null;
  return createElement(Collector, {
    key: reading.ask,
    onRead: reading.read,
    container: container ?? document.body,
    children,
  });
}

export function pointOf(event: Event | undefined): { x: number; y: number } | null {
  if (!event) return null;
  if ("touches" in event) {
    const touch = (event as TouchEvent).touches[0] ?? (event as TouchEvent).changedTouches[0];
    return touch ? { x: touch.clientX, y: touch.clientY } : null;
  }
  if (event instanceof MouseEvent) return { x: event.clientX, y: event.clientY };
  return null;
}

/** Only the main page's own document: a popped-out window's menus stay in the page. */
export function inMainDocument(event: Event | undefined) {
  const target = event?.target;
  return target instanceof Node && target.ownerDocument === document;
}

/**
 * Root state for a menu that may open as a system menu. `start` (from the root's
 * `onOpenChange`) reads the content and shows it at a point; when it can't, the web menu opens.
 */
export function useNativeMenu(kind: "contextMenus" | "selects", controlled: boolean) {
  const native = useContext(NativeMenusContext);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ x: number; y: number; ask: number } | null>(null);
  const asks = useRef(0);
  const enabled = !!native?.[kind] && !controlled;
  const read: Read = (items) => {
    const point = at;
    setAt(null);
    if (!items || !point || !native) return setOpen(true);
    if (items.length === 0) return;
    void native.popup(items, point).then((shown) => {
      if (!shown) setOpen(true);
    });
  };
  const provide = (children: ReactNode) =>
    createElement(ReadContext.Provider, { value: at ? { read, ask: at.ask } : null }, children);
  const start = (point: { x: number; y: number }) =>
    setAt((current) => current ?? { ...point, ask: ++asks.current });
  return { enabled, open, setOpen, start, provide };
}

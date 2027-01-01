import { isEditorPanel } from "./dock/lookup.ts";
import { resetSplit } from "./resetSplit.ts";
import { createElement, useEffect, useState, type ComponentType } from "react";
import type { DockviewApi, DockviewGroupPanel, IDockviewPanel } from "dockview-react";
import { PortalContainer } from "@sprocket/ui/lib/portal";
import { addShortcutWindow } from "../../shortcuts.ts";
import { isDesktop } from "../../desktop/platform.ts";

export const POPOUT_URL = "/popout.html";

interface WindowApi {
  getWindow(): Window;
  onDidLocationChange: (listener: () => void) => { dispose(): void };
  onDidGroupChange?: (listener: () => void) => { dispose(): void };
}

/** The window a panel, tab or group header shows in; it changes when the group pops out or back. */
function useOwnWindow(api: WindowApi | undefined) {
  const [own, setOwn] = useState(() => api?.getWindow());
  useEffect(() => {
    if (!api) return;
    const update = () => setOwn(api.getWindow());
    update();
    const subs = [api.onDidLocationChange(update), api.onDidGroupChange?.(update)];
    return () => subs.forEach((s) => s?.dispose());
  }, [api]);
  return own;
}

/** Menus and tooltips inside a dockview part open in its window, not always the main one. */
export function inOwnWindow<P extends object>(Part: ComponentType<P>) {
  return function InOwnWindow(props: P) {
    const own = useOwnWindow((props as { api?: WindowApi }).api);
    const container = own && own !== window ? own.document.body : undefined;
    return createElement(
      PortalContainer.Provider,
      { value: container },
      createElement(Part as ComponentType<object>, props),
    );
  };
}

export const inOwnWindows = <T extends object>(parts: T) =>
  Object.fromEntries(
    Object.entries(parts).map(([k, v]) => [k, inOwnWindow(v as ComponentType<object>)]),
  ) as T;

// A ResizeObserver only sees elements in its own window, so each one hands its targets to an
// observer in whichever window they're in now, and moves them along when they change windows.
const live = new Set<WindowResizeObserver>();
const Native = typeof window === "undefined" ? undefined : window.ResizeObserver;

class WindowResizeObserver implements ResizeObserver {
  #callback: ResizeObserverCallback;
  #targets = new Map<Element, { home: Window; options?: ResizeObserverOptions }>();
  #observers = new Map<Window, ResizeObserver>();

  constructor(callback: ResizeObserverCallback) {
    this.#callback = callback;
  }

  #in(home: Window) {
    let observer = this.#observers.get(home);
    if (!observer) {
      const Observer =
        home === window
          ? Native!
          : (home as Window & { ResizeObserver: typeof ResizeObserver }).ResizeObserver;
      observer = new Observer((entries) => this.#callback(entries, this));
      this.#observers.set(home, observer);
    }
    return observer;
  }

  observe(target: Element, options?: ResizeObserverOptions) {
    const home = target.ownerDocument.defaultView ?? window;
    this.#targets.set(target, { home, options });
    this.#in(home).observe(target, options);
    live.add(this);
  }

  unobserve(target: Element) {
    const at = this.#targets.get(target);
    if (!at) return;
    this.#observers.get(at.home)?.unobserve(target);
    this.#targets.delete(target);
  }

  disconnect() {
    for (const observer of this.#observers.values()) observer.disconnect();
    this.#observers.clear();
    this.#targets.clear();
    live.delete(this);
  }

  rehome() {
    for (const [target, at] of this.#targets) {
      const home = target.ownerDocument.defaultView ?? window;
      if (home === at.home) continue;
      this.#observers.get(at.home)?.unobserve(target);
      at.home = home;
      this.#in(home).observe(target, at.options);
    }
    for (const [home, observer] of this.#observers)
      if (home !== window && home.closed) {
        observer.disconnect();
        this.#observers.delete(home);
      }
  }
}

if (Native) window.ResizeObserver = WindowResizeObserver;

const rehomeAll = () => setTimeout(() => live.forEach((o) => o.rehome()));

// A popout's nodes belong to its own window, so `instanceof` doesn't know them.
function resetBorder(event: MouseEvent) {
  const sash = (event.target as Element).closest<HTMLElement>(".dv-sash");
  if (sash) resetSplit(sash);
}

// Editor code listens on the main window for drags and keys; a popout passes them on.
const FORWARDED = ["keydown", "keyup", "pointermove", "pointerup", "pointercancel"];

function bridge(popout: Window) {
  const root = popout.document.documentElement;
  const sync = () => {
    const main = document.documentElement;
    for (const { name } of Array.from(root.attributes))
      if (!main.hasAttribute(name)) root.removeAttribute(name);
    for (const { name, value } of main.attributes) root.setAttribute(name, value);
    popout.document.body.className = document.body.className;
  };
  sync();
  const observer = new MutationObserver(sync);
  observer.observe(document.documentElement, { attributes: true });
  observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  const forward = (e: Event) => {
    const copy = e.type.startsWith("key")
      ? new KeyboardEvent(e.type, e as KeyboardEvent)
      : new PointerEvent(e.type, e as PointerEvent);
    // Listeners still see where it happened, so typing in a field isn't a shortcut.
    Object.defineProperty(copy, "target", { value: e.target, configurable: true });
    if (!document.dispatchEvent(copy)) e.preventDefault();
  };
  for (const type of FORWARDED) popout.addEventListener(type, forward);
  popout.addEventListener("pointerdown", noShiftFloat, true);
  popout.addEventListener("dblclick", resetBorder);
  const stopShortcuts = addShortcutWindow(popout.document);
  return () => {
    stopShortcuts();
    observer.disconnect();
    for (const type of FORWARDED) popout.removeEventListener(type, forward);
    popout.removeEventListener("pointerdown", noShiftFloat, true);
    popout.removeEventListener("dblclick", resetBorder);
  };
}

/** Shift+click or Shift+drag on a tab or tab bar doesn't float it; the tab menu's Float does. */
export function noShiftFloat(e: PointerEvent) {
  const target = e.target as Element | null;
  if (!e.shiftKey || !target?.closest?.(".dv-tab, .dv-void-container")) return;
  // In a floating window, Shift+drag on the strip after the tabs docks the window.
  if (target.closest(".dv-resize-container .dv-void-container")) return;
  Object.defineProperty(e, "shiftKey", { value: false, configurable: true });
}

/** Each window a dock pops out to follows the theme and passes input to the editor. */
export function bridgePopouts(api: DockviewApi) {
  const bridges = new Map<Window, () => void>();
  api.onDidAddPopoutGroup(({ window: popout }) => {
    if (!bridges.has(popout)) bridges.set(popout, bridge(popout));
    rehomeAll();
  });
  api.onWillClosePopoutWindow(({ window: popout }) => {
    bridges.get(popout)?.();
    bridges.delete(popout);
    closeDesktopWindow(popout);
  });
  api.onDidRemovePopoutGroup(rehomeAll);
  api.onDidLayoutChange(rehomeAll);
}

/** Opens a tab or group in a window of its own (a native one in the desktop app). */
export function popOut(
  api: DockviewApi,
  item: IDockviewPanel | DockviewGroupPanel,
  position?: { left: number; top: number; width: number; height: number },
) {
  const id = crypto.randomUUID().slice(0, 8);
  void api.addPopoutGroup(item, { popoutUrl: `${POPOUT_URL}?window=${id}`, position });
}

const outside = (win: Window, x: number, y: number) =>
  x < win.screenX ||
  y < win.screenY ||
  x > win.screenX + win.outerWidth ||
  y > win.screenY + win.outerHeight;

/** Dropping a dragged tab or group outside the Sprocket windows moves it to a new window there. */
export function tearOffOnDrop(api: DockviewApi) {
  const watch = (nativeEvent: Event, item: IDockviewPanel | DockviewGroupPanel) => {
    const source = (nativeEvent.target as Node | null)?.ownerDocument?.defaultView;
    if (!source) return;
    const group = "group" in item ? item.group : item;
    if (group.api.location.type === "popout") return;
    // WebKit can report 0,0 on dragend, so the last position seen while dragging backs it up.
    let last: { x: number; y: number } | undefined;
    const track = (e: DragEvent) => {
      if (e.screenX || e.screenY) last = { x: e.screenX, y: e.screenY };
    };
    const end = (e: DragEvent) => {
      source.removeEventListener("drag", track as EventListener, true);
      const at = e.screenX || e.screenY ? { x: e.screenX, y: e.screenY } : last;
      if (!at || !outside(source, at.x, at.y) || !outside(window, at.x, at.y)) return;
      const box = group.element.getBoundingClientRect();
      try {
        popOut(api, item, {
          left: Math.round(at.x - 24),
          top: Math.round(at.y - 12),
          width: Math.max(320, Math.round(box.width)),
          height: Math.max(240, Math.round(box.height)),
        });
      } catch {
        // A blocked popup just leaves the tab where it was.
      }
    };
    source.addEventListener("drag", track as EventListener, true);
    source.addEventListener("dragend", end as EventListener, { capture: true, once: true });
  };
  api.onWillDragPanel((e) => watch(e.nativeEvent, e.panel));
  api.onWillDragGroup((e) => watch(e.nativeEvent, e.group));
}

// WebKit ignores close() on a window the page opened, so the desktop shell closes it.
function closeDesktopWindow(popout: Window) {
  if (!isDesktop()) return;
  const id = new URLSearchParams(popout.location.search).get("window");
  if (id) void import("@tauri-apps/api/core").then(({ invoke }) => invoke("close_popout", { id }));
}

/** Where a newly floated tab goes: the top left of the editor area, at half its size. */
// Floating windows sit in a layer over the whole workbench, so they can cover the bars too.
const FLOAT_LAYER = "sp-float-layer";
const EDITOR_AREA = "[data-editor-area]";

/** Moves the editor dock's floating windows and its popover menus into the workbench's layer. */
export function liftFloats(layer: HTMLElement) {
  const area = layer.parentElement?.querySelector(EDITOR_AREA);
  for (const part of area?.querySelectorAll(".dv-floating-overlay-host, .dv-popover-anchor") ?? [])
    layer.append(part);
}

export const floatLayerClass = (theme: string) => `${FLOAT_LAYER} ${theme}`;

function editorOrigin() {
  const layer = document.querySelector(`.${FLOAT_LAYER}`)?.getBoundingClientRect();
  const area = document.querySelector(EDITOR_AREA)?.getBoundingClientRect();
  return layer && area ? { x: area.left - layer.left, y: area.top - layer.top } : { x: 0, y: 0 };
}

export const floatBox = (api: DockviewApi) => {
  const origin = editorOrigin();
  return {
    x: origin.x + 40,
    y: origin.y + 40,
    width: Math.max(320, Math.round(api.width / 2)),
    height: Math.max(240, Math.round(api.height / 2)),
  };
};

/** Puts a floating or popped-out group back in the editor area. */
export function dockGroup(api: DockviewApi, group: DockviewGroupPanel) {
  const places = api.groups.filter((g) => g !== group && g.api.location.type === "grid");
  const files = group.panels.some((p) => isEditorPanel(p.id));
  const target = (files && places.find((g) => !g.panels.length)) || places[0];
  if (target) group.api.moveTo({ group: target, position: "center" });
  else group.api.moveTo({ position: "right" });
}

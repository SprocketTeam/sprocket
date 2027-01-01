import { useSyncExternalStore } from "react";
import type { EditorView } from "@codemirror/view";
import { emit } from "../../listeners.ts";
import { isDesktop } from "../../desktop/platform.ts";

// The query lives here, not in the bar, so it carries over between the blocks and the code view.
let state = {
  open: false,
  seq: 0,
  query: "",
  replace: "",
  showReplace: false,
  matchCase: false,
  wholeWord: false,
  regex: false,
  everywhere: false,
};
const listeners = new Set<() => void>();

function set(next: Partial<typeof state>) {
  state = { ...state, ...next };
  emit(listeners);
}

export const openFind = (withReplace = false) =>
  set({ open: true, seq: state.seq + 1, ...(withReplace && { showReplace: true }) });
export const closeFind = () => set({ open: false });
export const setFind = (patch: Partial<Omit<typeof state, "open" | "seq">>) => set(patch);
export const findIsOpen = () => state.open;

export function useFind() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

const targets = new Map<string, HTMLElement>();
const targetListeners = new Set<() => void>();
let targetsVersion = 0;

export function registerFindTarget(scriptId: string, el: HTMLElement) {
  targets.set(scriptId, el);
  targetsVersion++;
  emit(targetListeners);
  return () => {
    if (targets.get(scriptId) !== el) return;
    targets.delete(scriptId);
    targetsVersion++;
    emit(targetListeners);
  };
}

export function useFindTarget(scriptId: string | null) {
  useSyncExternalStore(
    (l) => {
      targetListeners.add(l);
      return () => targetListeners.delete(l);
    },
    () => targetsVersion,
    () => targetsVersion,
  );
  return scriptId ? targets.get(scriptId) : undefined;
}

// A text view's own Find, so Mod+F opens it while that view shows.
const textFinds = new Map<string, () => void>();

export function registerTextFind(scriptId: string, open: () => void) {
  textFinds.set(scriptId, open);
  return () => {
    if (textFinds.get(scriptId) === open) textFinds.delete(scriptId);
  };
}

export const textFind = (scriptId: string) => textFinds.get(scriptId);

const textViews = new Map<string, EditorView>();
const textViewListeners = new Set<() => void>();
let textViewsVersion = 0;

const touchTextViews = () => {
  textViewsVersion++;
  emit(textViewListeners);
};

export function registerTextView(scriptId: string, view: EditorView) {
  textViews.set(scriptId, view);
  touchTextViews();
  return () => {
    if (textViews.get(scriptId) !== view) return;
    textViews.delete(scriptId);
    touchTextViews();
  };
}

export const textViewOf = (scriptId: string) => textViews.get(scriptId);

/** The code view's text or selection changed, so the bar's match count may have. */
export const textViewChanged = touchTextViews;

export function useTextView(scriptId: string | null) {
  const version = useSyncExternalStore(
    (l) => {
      textViewListeners.add(l);
      return () => textViewListeners.delete(l);
    },
    () => textViewsVersion,
    () => textViewsVersion,
  );
  return { view: scriptId ? textViews.get(scriptId) : undefined, version };
}

// The desktop app has no browser Find to hand a repeated Mod+F to.
export const browserHasFind = () => !isDesktop();

// The Settings tab's search field, so Mod+F focuses it while that tab shows.
let settingsFind: { focus: () => void; focused: () => boolean } | null = null;

export function registerSettingsFind(find: NonNullable<typeof settingsFind>) {
  settingsFind = find;
  return () => {
    if (settingsFind === find) settingsFind = null;
  };
}

export const getSettingsFind = () => settingsFind;

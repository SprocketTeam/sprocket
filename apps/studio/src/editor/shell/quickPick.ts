import { RiErrorWarningLine, type RemixiconComponentType } from "@remixicon/react";
import { useSyncExternalStore, type ReactNode } from "react";
import { emit } from "../../listeners.ts";
import { ranked } from "./projectSearch.ts";

export interface QuickPickItem {
  id: string;
  label: string;
  detail?: string;
  icon?: RemixiconComponentType;
  /** Shown in place of the icon, like a theme's swatch. */
  media?: ReactNode;
  /** Items with a group are listed under it instead of the pick's title. */
  group?: string;
  checked?: boolean;
  // Call showQuickPick here to go another step deeper; otherwise the palette closes, once a promise
  // from this settles.
  run: () => unknown;
}

export interface QuickPick {
  title: string;
  placeholder?: string;
  items: QuickPickItem[] | ((query: string) => QuickPickItem[]);
  /** More items are on their way. */
  loading?: boolean;
  /** Runs when it closes, picked or not (after the pick's `run`). */
  onDismiss?: () => void;
  /** The highlight moved by keyboard, pointer or typing; not the first item highlighted on open. */
  onHighlight?: (item: QuickPickItem | undefined) => void;
}

let stack: QuickPick[] = [];
const listeners = new Set<() => void>();

function set(next: QuickPick[]) {
  stack = next;
  emit(listeners);
}

export const quickPicks = {
  get: () => stack,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  pop: () => {
    stack.at(-1)?.onDismiss?.();
    set(stack.slice(0, -1));
  },
  clear: () => {
    if (!stack.length) return;
    for (const pick of stack) pick.onDismiss?.();
    set([]);
  },
};

export function showQuickPick(pick: QuickPick) {
  set([...stack, pick]);
}

/** Changes an open pick, like when its items arrive; false once it was closed. */
export function updateQuickPick(old: QuickPick, next: QuickPick) {
  if (!stack.includes(old)) return false;
  set(stack.map((pick) => (pick === old ? next : pick)));
  return true;
}

/** Asks for a line of text in the palette, like a name. */
export function askText({
  title,
  placeholder,
  icon,
  problem,
  done,
}: {
  title: string;
  placeholder: string;
  icon?: RemixiconComponentType;
  /** Why the text can't be used, if it can't. */
  problem?: (text: string) => string | undefined;
  done: (text: string) => unknown;
}) {
  showQuickPick({
    title,
    placeholder,
    items: (query) => {
      const text = query.trim();
      if (!text) return [];
      const wrong = problem?.(text);
      if (wrong) return [{ id: "invalid", label: wrong, icon: RiErrorWarningLine, run: () => {} }];
      return [{ id: "text", label: text, icon, run: () => done(text) }];
    },
  });
}

const NONE: QuickPick[] = [];

export function useQuickPicks() {
  return useSyncExternalStore(quickPicks.subscribe, quickPicks.get, () => NONE);
}

export function quickPickItems(pick: QuickPick, query: string) {
  if (typeof pick.items === "function") return pick.items(query);
  const q = query.trim().toLowerCase();
  const found = pick.items.filter((item) =>
    `${item.label} ${item.detail ?? ""}`.toLowerCase().includes(q),
  );
  return found.length || !q
    ? found
    : ranked(pick.items, q, (item) => item.label).map(({ item }) => item);
}

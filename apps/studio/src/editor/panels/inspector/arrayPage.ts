import { createContext } from "react";

/** Opens a list prop's page; null where the Inspector has no page to open (the list edits inline). */
export const OpenArrayPage = createContext<((prop: string) => void) | null>(null);

export const itemCount = (n: number) => (n === 0 ? "No items" : n === 1 ? "1 item" : `${n} items`);

export const isListKind = (kind: string) =>
  kind === "list" || kind === "scenes" || kind === "sounds";

export const asItems = (value: unknown): string[] =>
  Array.isArray(value) ? value.map((v) => String(v)) : [];

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= items.length) return [...items];
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, moved!);
  return next;
}

export const removeItem = <T>(items: readonly T[], at: number): T[] =>
  items.filter((_, i) => i !== at);

export const setItem = <T>(items: readonly T[], at: number, value: T): T[] =>
  items.map((item, i) => (i === at ? value : item));

/** Which list page is open: a prop of one node, so selecting another node closes it. */
export interface ArrayPageState {
  owner: string;
  prop: string;
}

const PAGE_KEY = "sprocket:inspector-page";

// Kept for the tab, so a reload (a code update, or the studio updating) reopens the same list.
export function rememberedPage(): ArrayPageState | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(PAGE_KEY) ?? "null") as ArrayPageState | null;
    return saved && typeof saved.owner === "string" && typeof saved.prop === "string"
      ? saved
      : null;
  } catch {
    return null;
  }
}

export function rememberPage(page: ArrayPageState | null) {
  try {
    if (page) sessionStorage.setItem(PAGE_KEY, JSON.stringify(page));
    else sessionStorage.removeItem(PAGE_KEY);
  } catch {
    // Storage can be off (a private window); the page just won't come back after a reload.
  }
}

export function openPage(
  page: ArrayPageState | null,
  owner: string | null,
  props: readonly string[],
): string | null {
  if (!page || page.owner !== owner || !props.includes(page.prop)) return null;
  return page.prop;
}

/** A script variable's list page: its key in the Inspector's open page, beside the props. */
export const variablePageKey = (scriptId: string, name: string) => `var:${scriptId}:${name}`;

export function parseVariablePage(prop: string | undefined) {
  const [tag, scriptId, ...name] = (prop ?? "").split(":");
  return tag === "var" && scriptId && name.length ? { scriptId, name: name.join(":") } : null;
}

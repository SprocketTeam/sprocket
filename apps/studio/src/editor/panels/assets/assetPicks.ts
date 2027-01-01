import { useSyncExternalStore } from "react";
import { createRequest } from "../../../extensions/requests.ts";

// Kept outside the panel, so a click or a drag only renders the items it touches.

export const pickedAssets = createRequest<string[]>([]);
/** What the panel lists now. A picked item that a filter hides doesn't count. */
export const shownAssets = createRequest<ReadonlySet<string>>(new Set());

export type DropAt = { id: string; side: "before" | "after" | "into" } | null;

export const dropAt = createRequest<DropAt>(null);
export const lifted = createRequest<readonly string[]>([]);

const INTO = "bg-info/15 outline-solid outline-1 -outline-offset-1 outline-info";
const EDGE = {
  grid: {
    before: "shadow-[inset_2px_0_0_var(--color-info)]",
    after: "shadow-[inset_-2px_0_0_var(--color-info)]",
  },
  list: {
    before: "shadow-[inset_0_2px_0_var(--color-info)]",
    after: "shadow-[inset_0_-2px_0_var(--color-info)]",
  },
};

/** How a place shows that a drag would drop there. */
export function useDropMark(id: string, grid: boolean) {
  const side = useSyncExternalStore(dropAt.subscribe, () => {
    const at = dropAt.get();
    return at?.id === id ? at.side : undefined;
  });
  return side && (side === "into" ? INTO : EDGE[grid ? "grid" : "list"][side]);
}

export const useLifted = (id: string) =>
  useSyncExternalStore(lifted.subscribe, () => lifted.get().includes(id));

import { createVirtualizer } from "@ui-sdk/core";
import { useLayoutEffect, useState, useSyncExternalStore } from "react";

export interface VirtualOptions<Row> {
  rows: readonly Row[];
  /** A row's height before it's measured. */
  estimate: (row: Row, index: number) => number;
  key?: (row: Row, index: number) => string;
  overscan?: number;
  /** Rows that stay in the page wherever the list is, like the one with focus. */
  keep?: () => readonly number[];
}

/**
 * ui-sdk's virtualizer as a hook: renders only the rows in view. The rows can change in any
 * render, and `items` are always theirs. A component that uses it needs "use no memo", because
 * the virtualizer changes itself.
 */
export function useVirtual<Row>(options: VirtualOptions<Row>) {
  "use no memo";
  const [list] = useState(() => {
    let now = options;
    let updating = false;
    const virtual = createVirtualizer({
      count: () => now.rows.length,
      estimate: (i) => now.estimate(now.rows[i]!, i),
      key: (i) => now.key?.(now.rows[i]!, i) ?? String(i),
      overscan: options.overscan,
      keep: () => now.keep?.() ?? [],
    });
    return {
      virtual,
      items: () => virtual.items(),
      subscribe: (listener: () => void) => virtual.subscribe(() => updating || listener()),
      update(next: VirtualOptions<Row>) {
        const changed = next.rows !== now.rows;
        now = next;
        if (!changed) return;
        updating = true;
        virtual.refresh();
        updating = false;
      },
    };
  });
  list.update(options);
  const items = useSyncExternalStore(list.subscribe, list.items, list.items);
  // Fewer rows can move the scroller, which only shows once they're in the page.
  useLayoutEffect(() => list.virtual.refresh(), [list, options.rows]);
  return { virtual: list.virtual, items, size: list.virtual.size() };
}

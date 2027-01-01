import { createParts } from "@ui-sdk/react/primitive";
import { cn } from "@sprocket/ui/lib/utils";
import * as React from "react";
import { sortable, type SortableOptions } from "../lib/sortable.ts";

const parts = createParts(sortable, { root: "div", item: "div", handle: "button" });

/** Where one item went, from two orders of the same keys. */
export function movedItem(before: readonly string[], after: readonly string[]) {
  const from = before.findIndex((key, i) => key !== after[i]);
  if (from < 0) return null;
  const to = before.findLastIndex((key, i) => key !== after[i]);
  return after[to] === before[from] ? { from, to } : { from: to, to: from };
}

/**
 * A list people put in order, by its handles or with Space and the arrow keys. `children` are its
 * items, in the order of `ids`, or a function that gets each id in the order to show.
 */
function Sortable({
  ids,
  onMove,
  children,
  ...props
}: Omit<SortableOptions, "value" | "onValueChange"> & {
  ids: string[];
  /** Says where an item goes; `false` puts it back. */
  onMove: (from: number, to: number) => boolean | void;
  className?: string;
  render?: React.ReactElement;
  "aria-label"?: string;
  children: React.ReactNode[] | ((id: string, moving: string | null) => React.ReactNode);
}) {
  return (
    <parts.Root
      {...props}
      value={ids}
      onValueChange={(order, details) => {
        const moved = movedItem(ids, order);
        if (moved && onMove(moved.from, moved.to) === false) details.cancel();
      }}
    >
      {({ order, moving }) =>
        order.map((id) =>
          typeof children === "function" ? children(id, moving) : children[ids.indexOf(id)],
        )
      }
    </parts.Root>
  );
}

function SortableItem({ className, ...props }: React.ComponentProps<typeof parts.Item>) {
  return (
    <parts.Item
      className={cn(
        "motion-reorder data-dragging:opacity-40 data-drag-preview:max-h-40 data-drag-preview:overflow-hidden! data-drag-preview:rounded-md data-drag-preview:opacity-100! data-drag-preview:shadow-lg data-drag-preview:ring-1 data-drag-preview:ring-fg/10 not-data-dragging:data-moving:ring-2 not-data-dragging:data-moving:ring-ring not-data-dragging:data-moving:ring-inset",
        className,
      )}
      {...props}
    />
  );
}

const SortableHandle = parts.Handle;

export { Sortable, SortableItem, SortableHandle };

import { RiArrowDownLine, RiArrowUpLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { useState, type ReactNode } from "react";

export interface Sort<By extends string> {
  by: By;
  down: boolean;
}

/** Text goes from A to Z first, and numbers and dates from the most. */
export type Column<Item> = { text: (item: Item) => string } | { number: (item: Item) => number };

const order = <Item,>(column: Column<Item>, a: Item, b: Item) =>
  "text" in column
    ? column.text(a).localeCompare(column.text(b))
    : column.number(a) - column.number(b);

/** Pressing the column it's sorted by turns it around. */
export function useSort<Item, By extends string>(columns: Record<By, Column<Item>>, first: By) {
  const natural = (by: By): Sort<By> => ({ by, down: "number" in columns[by] });
  const [sort, setSort] = useState(() => natural(first));
  return {
    sort,
    sortBy: (by: By) => setSort((now) => (now.by === by ? { by, down: !now.down } : natural(by))),
    pick: (by: By) => setSort(natural(by)),
    sorted: (items: Item[]) => {
      const column = columns[sort.by];
      return items.toSorted((a, b) => (sort.down ? order(column, b, a) : order(column, a, b)));
    },
  };
}

export function SortHead<By extends string>({
  by,
  sort,
  onSort,
  className,
  children,
}: {
  by: By;
  sort: Sort<By>;
  onSort: (by: By) => void;
  className?: string;
  children: ReactNode;
}) {
  const active = sort.by === by;
  const Icon = sort.down ? RiArrowDownLine : RiArrowUpLine;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.down ? "descending" : "ascending") : undefined}
      className={cn("p-0 font-normal", className)}
    >
      <button
        type="button"
        onClick={() => onSort(by)}
        className="motion-hover inline-flex h-9 items-center gap-1 rounded-sm outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-ring/50 in-aria-[sort]:text-fg"
      >
        {children}
        <Icon aria-hidden="true" className={cn("size-3.5", !active && "invisible")} />
      </button>
    </th>
  );
}

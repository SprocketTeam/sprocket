import { usePart, usePrimitive, createParts } from "@ui-sdk/react/primitive";
import type { TreeReorderRow } from "@ui-sdk/core";
import { cn } from "@sprocket/ui/lib/utils";
import * as React from "react";
import { useVirtual } from "../hooks/use-virtual.ts";
import { rowList, type RowListOptions } from "../lib/row-list.ts";

const parts = createParts(rowList, { item: "div", lasso: "div" });

export interface RowListHandle {
  /** Moves the keyboard to a row, now or as soon as it's in the page. */
  focus(key?: string): void;
  reveal(key: string): void;
}

export interface PlacedRow {
  key: string;
  depth: number;
  /** Its place in a list that only renders some rows. Spread it on the item. */
  place: {
    style?: React.CSSProperties;
    "aria-level": number;
    "aria-posinset": number;
    "aria-setsize": number;
  };
}

type Props = Omit<RowListOptions, "onReveal"> &
  Omit<React.ComponentProps<"div">, keyof RowListOptions | "children" | "ref"> & {
    ref?: React.Ref<HTMLDivElement>;
    handle?: React.Ref<RowListHandle>;
    /** The row another view picked, which the list scrolls to and Tab lands on. */
    active?: string | null;
    /** Each row's height in pixels, with `rows`, to render only the ones in view. */
    rowHeight?: number | ((key: string) => number);
    /** The items, or with `rowHeight`, what each row renders. */
    children?: React.ReactNode | ((row: PlacedRow) => React.ReactNode);
  };

/**
 * A list, a tree, or a grid that people pick from: one tab stop, arrows, typing to find a row,
 * ranges with Shift, and a box drawn from empty space. It scrolls itself, and is made of ui-sdk's
 * behaviors.
 */
function RowList({
  value,
  onValueChange,
  mode,
  pickOnMove,
  layout,
  rows,
  onOpenChange,
  onReorder,
  canReorder,
  onItemKeyDown,
  lasso,
  active,
  rowHeight,
  handle,
  className,
  children,
  ...props
}: Props) {
  const show = React.useRef<((key: string) => void) | null>(null);
  const root = React.useRef<HTMLDivElement>(null);
  const reveal = React.useCallback((key: string) => {
    if (show.current) show.current(key);
    else
      root.current
        ?.querySelector(`[data-key="${CSS.escape(key)}"]`)
        ?.scrollIntoView({ block: "nearest" });
  }, []);
  const list = usePrimitive(rowList, {
    value,
    onValueChange,
    mode,
    pickOnMove,
    layout,
    rows,
    onOpenChange,
    onReorder,
    canReorder,
    onItemKeyDown,
    lasso,
    onReveal: reveal,
  });
  React.useImperativeHandle(
    handle,
    () => ({ focus: (key) => list.api.roving.focus(key), reveal }),
    [list, reveal],
  );
  // `list` is a new object whenever the rows change, which must not scroll back to the active row.
  const { instance } = list;
  const listed = !rows || rows.some((row) => row.key === active);
  React.useEffect(() => {
    if (!active || !listed) return;
    instance.api.stopAt(active);
    reveal(active);
  }, [instance, active, listed, reveal]);
  return usePart(
    list,
    "root",
    {},
    {
      ...props,
      ref: useBoth(root, props.ref),
      className: cn("relative", className),
      children:
        rowHeight && typeof children === "function" ? (
          (state) => (
            <VirtualRows
              rows={state.rows}
              focused={state.focused}
              moving={state.moving}
              height={rowHeight}
              show={show}
            >
              {children}
            </VirtualRows>
          )
        ) : (
          <>
            {children as React.ReactNode}
            {lasso && (
              <parts.Lasso className="pointer-events-none absolute z-10 rounded-xs border border-primary/70 bg-primary/10" />
            )}
          </>
        ),
    },
    "div",
  );
}

function useBoth<T>(a: React.RefObject<T | null>, b: React.Ref<T> | undefined) {
  return React.useCallback(
    (el: T | null) => {
      a.current = el;
      const undo = typeof b === "function" ? b(el) : b && void (b.current = el);
      return () => {
        a.current = null;
        if (typeof undo === "function") undo();
        else if (typeof b === "function") b(null);
        else if (b) b.current = null;
      };
    },
    [a, b],
  );
}

/** Each row's place among the rows beside it, which a flat list can't show a screen reader. */
function placesOf(rows: readonly TreeReorderRow[]) {
  const places = new Map<string, { index: number; group: { size: number } }>();
  const open: { size: number }[] = [];
  for (const { key, depth } of rows) {
    open.length = Math.min(open.length, depth + 1);
    const group = (open[depth] ??= { size: 0 });
    places.set(key, { index: ++group.size, group });
  }
  return places;
}

function VirtualRows({
  rows,
  focused,
  moving,
  height,
  show,
  children,
}: {
  rows: readonly TreeReorderRow[];
  focused: string | null;
  moving: string | null;
  height: number | ((key: string) => number);
  show: React.RefObject<((key: string) => void) | null>;
  children: (row: PlacedRow) => React.ReactNode;
}) {
  "use no memo";
  const kept = React.useMemo(
    () => [focused, moving].flatMap((key) => (key ? [rows.findIndex((r) => r.key === key)] : [])),
    [rows, focused, moving],
  );
  const { virtual, items, size } = useVirtual({
    rows,
    estimate: (row) => (typeof height === "function" ? height(row.key) : height),
    key: (row) => row.key,
    overscan: 8,
    keep: () => kept,
  });
  const places = React.useMemo(() => placesOf(rows), [rows]);
  const body = React.useRef<HTMLDivElement>(null);
  const latest = React.useRef(rows);
  React.useLayoutEffect(() => {
    latest.current = rows;
  }, [rows]);
  React.useLayoutEffect(() => {
    // The list's own ref isn't set yet when this runs.
    const stop = virtual.connect(body.current!.parentElement!);
    show.current = (key) =>
      virtual.scrollToIndex(
        latest.current.findIndex((r) => r.key === key),
        { behavior: "instant" },
      );
    return () => {
      stop();
      show.current = null;
    };
  }, [virtual, show]);
  // A row that's picked up stays in view as the arrows move it.
  const at = moving ? rows.findIndex((r) => r.key === moving) : -1;
  React.useLayoutEffect(() => {
    if (at >= 0) virtual.scrollToIndex(at, { behavior: "instant" });
  }, [virtual, at]);
  return (
    <div ref={body} role="presentation" className="relative" style={{ height: size }}>
      {items.map(({ index, start, size: height }) => {
        const row = rows[index]!;
        const place = places.get(row.key)!;
        return (
          <React.Fragment key={row.key}>
            {children({
              key: row.key,
              depth: row.depth,
              place: {
                style: { position: "absolute", insetInline: 0, top: start, height },
                "aria-level": row.depth + 1,
                "aria-posinset": place.index,
                "aria-setsize": place.group.size,
              },
            })}
          </React.Fragment>
        );
      })}
    </div>
  );
}

const RowListItem = parts.Item;

export { RowList, RowListItem };

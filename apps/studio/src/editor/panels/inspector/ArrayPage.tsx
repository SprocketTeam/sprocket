import {
  RiAddLine,
  // RiArrowLeftLine,
  RiArrowRightSLine,
  RiCloseLine,
  RiDeleteBinLine,
  RiDraggable,
} from "@remixicon/react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@sprocket/ui/chrome/breadcrumb";
import { cn } from "@sprocket/ui/lib/utils";
import { useId, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@sprocket/ui/chrome/alert-dialog";
import { Button } from "@sprocket/ui/chrome/button";
import { Sortable, SortableHandle, SortableItem } from "@sprocket/ui/chrome/sortable";
import { itemCount, moveItem, removeItem, setItem } from "./arrayPage.ts";
import { itemEditorFor } from "./itemEditorFor.ts";
import { useAssetDrop } from "../../../ui/useAssetDrop.ts";
import { useKept } from "../../../ui/useKept.ts";

export function ArrayRow({
  id,
  prop,
  count,
  open,
}: {
  id: string;
  prop: string;
  count: number;
  open: (prop: string) => void;
}) {
  return (
    <button
      id={id}
      type="button"
      data-array-row={prop}
      className="flex h-7 w-full min-w-0 items-center rounded-md border border-border pl-2 text-left text-xs/relaxed transition-colors outline-none hover-self:bg-input/50 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 dark:bg-input/30"
      onClick={() => open(prop)}
    >
      <span className={cn("min-w-0 flex-1 truncate", count === 0 && "text-muted-fg")}>
        {itemCount(count)}
      </span>
      <span className="mr-0.5 flex size-6 shrink-0 items-center justify-center text-muted-fg">
        <RiArrowRightSLine className="size-3.5" />
      </span>
    </button>
  );
}

export function ArrayPage({
  owner,
  type,
  prop,
  kind,
  items,
  set,
  onBack,
  onAssetDrop,
  confirmRemove,
  blank,
}: {
  /** What the list belongs to, for the breadcrumb. */
  owner: string;
  /** Its node type, or another name an item editor is registered under. */
  type: string;
  prop: string;
  kind: string;
  items: string[];
  set: (items: string[]) => void;
  onBack: () => void;
  /** Adds an image or sound dragged from Assets as a new item; says whether it took it. */
  onAssetDrop?: (assetId: string, ids: string[]) => boolean;
  /** What to ask before removing an item; nothing removes it right away. */
  confirmRemove?: (item: string) => { title: string; description: string } | undefined;
  /** What Add puts at the end when the item editor doesn't say. */
  blank?: string;
}) {
  const [removing, setRemoving] = useState<{
    at: number;
    title: string;
    description: string;
  } | null>(null);
  const shown = useKept(removing);
  const { Editor, create, block, name, fixed } = itemEditorFor(type, prop, kind);
  const { over, dropProps } = useAssetDrop(onAssetDrop);
  const [keys, setKeys] = useItemKeys(items.length);
  const removeAt = (at: number) => {
    setKeys(removeItem(keys, at));
    set(removeItem(items, at));
  };
  return (
    <div
      className="flex size-full flex-col text-sm"
      onKeyDown={(e) => {
        // Popups inside rows are portaled; their Escape only closes them.
        if (e.key !== "Escape" || e.defaultPrevented) return;
        if (!e.currentTarget.contains(e.target as Node)) return;
        e.preventDefault();
        onBack();
      }}
    >
      <header className="flex shrink-0 items-center gap-1 border-b py-1.5 pr-3 pl-1.5">
        {/* <Button
          variant="ghost"
          size="icon-sm"
          autoFocus
          aria-label="Back"
          tooltip="Back"
          tooltipSide="bottom"
          onClick={onBack}
        >
          <RiArrowLeftLine />
        </Button> */}
        <Breadcrumb className="min-w-0 flex-1">
          <BreadcrumbList className="flex-nowrap gap-1">
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbLink
                render={<button type="button" onClick={onBack} />}
                className="truncate outline-none focus-visible:underline"
              >
                {owner}
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbPage className="truncate font-mono font-medium">{prop}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <span className="shrink-0 text-xs text-muted-fg tabular-nums">
          {itemCount(items.length)}
        </span>
      </header>
      <div
        className={cn("min-h-0 flex-1 overflow-auto", over && "ring-2 ring-primary ring-inset")}
        {...dropProps}
      >
        {items.length === 0 ? (
          <p className="px-3 py-2 text-xs text-muted-fg">No items</p>
        ) : (
          <Sortable
            ids={keys}
            fixed={keys.filter((_, i) => fixed?.(i, items[i] ?? ""))}
            label={(key) => name?.(items[keys.indexOf(key)] ?? "") || `Item ${keys.indexOf(key)}`}
            onMove={(from, to) => {
              if (fixed?.(to, items[to] ?? "")) return false;
              setKeys(moveItem(keys, from, to));
              set(moveItem(items, from, to));
            }}
            render={<ol />}
            aria-label={prop}
            className={cn(!block && "py-1")}
          >
            {(key, moving) => {
              const i = keys.indexOf(key);
              const item = items[i] ?? "";
              return (
                <ItemRow
                  key={key}
                  sortId={key}
                  index={i}
                  prop={prop}
                  block={block}
                  fixed={fixed?.(i, item)}
                  name={name?.(item)}
                  folded={!!name && moving !== null}
                  onRemove={() => {
                    const ask = confirmRemove?.(item);
                    if (ask) setRemoving({ at: i, ...ask });
                    else removeAt(i);
                  }}
                >
                  {(id) => (
                    <Editor
                      id={id}
                      value={item}
                      index={i}
                      items={items}
                      onChange={(v) => set(setItem(items, i, v))}
                    />
                  )}
                </ItemRow>
              );
            }}
          </Sortable>
        )}
        <div className="flex px-3 py-2">
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={() => set([...items, create?.(items) ?? blank ?? ""])}
          >
            <RiAddLine /> Add Item
          </Button>
        </div>
      </div>
      <AlertDialog open={!!removing} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{shown?.title}</AlertDialogTitle>
            <AlertDialogDescription>{shown?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (removing) removeAt(removing.at);
                setRemoving(null);
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** A key for each item, which stays with it when the list changes order, since items can be the same. */
function useItemKeys(count: number) {
  const [keys, setKeys] = useState<string[]>([]);
  if (keys.length === count) return [keys, setKeys] as const;
  const next = keys.slice(0, count);
  while (next.length < count) next.push(crypto.randomUUID());
  setKeys(next);
  return [next, setKeys] as const;
}

function ItemRow({
  sortId,
  index,
  prop,
  block,
  fixed,
  name,
  folded,
  onRemove,
  children,
}: {
  sortId: string;
  index: number;
  prop: string;
  block?: boolean;
  /** Stays put and can't be removed, like the Master bus. */
  fixed?: boolean;
  /** What it shows instead of its editor while the list is reordered, and on the copy that's dragged. */
  name?: string;
  folded: boolean;
  onRemove: () => void;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  // The index turns into the drag handle on hover, in the same spot.
  const grip = (
    <span className="relative flex h-7 w-5 shrink-0 items-center justify-center">
      <SortableHandle
        value={sortId}
        hidden={fixed}
        className="peer absolute inset-0 z-10 flex cursor-grab touch-none items-center justify-center rounded-sm text-muted-fg opacity-0 outline-none group-hover/item:opacity-100 hover:bg-accent hover:text-fg focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/30 in-data-moving:opacity-100"
        aria-label={`Reorder item ${index}`}
      >
        <RiDraggable className="size-3.5" />
      </SortableHandle>
      <label
        htmlFor={block ? undefined : id}
        className={cn(
          "font-mono text-xs text-muted-fg tabular-nums peer-focus-visible:opacity-0",
          !fixed && "group-hover/item:opacity-0 in-data-moving:opacity-0",
        )}
      >
        {index}
      </label>
    </span>
  );
  const remove = fixed ? null : block ? (
    <Button
      variant="ghost"
      size="sm"
      className="w-full text-destructive"
      aria-label={`Remove ${prop} item ${index}`}
      onClick={onRemove}
    >
      <RiDeleteBinLine /> Remove
    </Button>
  ) : (
    <Button
      variant="ghost"
      size="icon-xs"
      className="text-muted-fg hover:text-destructive"
      aria-label={`Remove ${prop} item ${index}`}
      tooltip="Remove"
      tooltipSide="top"
      onClick={onRemove}
    >
      <RiCloseLine />
    </Button>
  );
  const row = cn(
    "flex gap-1 pr-3 pl-1",
    block ? "items-start border-b py-2.5" : "items-center py-0.5",
  );
  const editor = block ? (
    <div className="grid min-w-0 flex-1 justify-items-start gap-1.5">
      <div className="w-full">{children(id)}</div>
      {remove}
    </div>
  ) : (
    <>
      <div className="flex min-w-0 flex-1 items-center">{children(id)}</div>
      {remove}
    </>
  );
  return (
    <SortableItem
      value={sortId}
      render={<li />}
      className={cn(
        "group/item relative bg-background",
        name !== undefined && "data-drag-preview:h-auto!",
      )}
    >
      {name !== undefined && (
        <FoldedRow name={name} className={cn(!folded && "hidden in-data-drag-preview:flex")} />
      )}
      {/* Stays in the page while folded: its handle has the keyboard and the pointer. */}
      <div
        className={cn(
          row,
          name !== undefined && "in-data-drag-preview:hidden",
          folded && "absolute inset-0 overflow-hidden opacity-0",
        )}
      >
        {grip}
        {editor}
      </div>
    </SortableItem>
  );
}

// The grip's spot and the top padding match a block row's, so the grip stays under the pointer.
function FoldedRow({ name, className }: { name: string; className?: string }) {
  return (
    <div className={cn("flex items-center gap-1 border-b pt-2.5 pr-3 pb-0.5 pl-1", className)}>
      <span className="flex h-7 w-5 shrink-0 items-center justify-center text-muted-fg">
        <RiDraggable className="size-3.5" />
      </span>
      <span className={cn("min-w-0 flex-1 truncate font-mono text-xs", !name && "text-muted-fg")}>
        {name || "No name"}
      </span>
    </div>
  );
}

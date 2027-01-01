import {
  RiArrowDownSLine,
  RiArrowRightSLine,
  RiArtboardLine,
  RiBringForward,
  RiBringToFront,
  RiEyeLine,
  RiEyeOffLine,
  RiSendBackward,
  RiSendToBack,
} from "@remixicon/react";
import { useState, type ReactNode } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Button } from "@sprocket/ui/chrome/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { carryProps } from "../../../ui/carryProps.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { InlineRename } from "../../../ui/InlineRename.tsx";

export interface LayerRow {
  id: string;
  name: string;
  hidden: boolean;
  icon: ReactNode;
  /** How many groups it's in. */
  depth?: number;
  /** A group around it is hidden. */
  inHidden?: boolean;
  /** For a group: whether its rows show. */
  open?: boolean;
}

/** Where dragged rows land: over or under a row in the list, or into a group. */
export interface RowDrop {
  id: string;
  where: "before" | "after" | "into";
}

export interface Arrange {
  forward: () => void;
  backward: () => void;
  front: () => void;
  back: () => void;
}

/** Shapes, groups or paint layers, frontmost first: pick, drag to reorder, hide and rename. */
export function LayersPanel({
  rows,
  selected,
  onSelect,
  onMove,
  onToggleOpen,
  onToggleHidden,
  onRename,
  arrange,
  onGroup,
  onUngroup,
  actions,
  background,
}: {
  rows: LayerRow[];
  selected: string[];
  onSelect: (id: string, how: "only" | "toggle" | "range") => void;
  /** Moves the rows; null puts them last. */
  onMove: (ids: string[], to: RowDrop | null) => void;
  onToggleOpen?: (id: string) => void;
  onToggleHidden: (id: string) => void;
  onRename: (id: string, name: string) => void;
  /** Left out when nothing is picked. */
  arrange?: Arrange;
  /** Left out when what's picked can't be grouped, or holds no group. */
  onGroup?: () => void;
  onUngroup?: () => void;
  actions?: ReactNode;
  /** The canvas under every layer, pinned last: picking it shows the picture's size. */
  background: { picked: boolean; onPick: () => void };
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string[] | null>(null);
  const [dropAt, setDropAt] = useState<RowDrop | "end" | null>(null);
  const arrangeButtons: [string, ReactNode, (() => void) | undefined][] = [
    ["Bring to Front", <RiBringToFront key="f" />, arrange?.front],
    ["Bring Forward", <RiBringForward key="fw" />, arrange?.forward],
    ["Send Backward", <RiSendBackward key="bw" />, arrange?.backward],
    ["Send to Back", <RiSendToBack key="b" />, arrange?.back],
  ];

  return (
    <div className="flex min-h-44 flex-1 flex-col">
      <div className="flex h-8 shrink-0 items-center gap-0.5 border-b px-2">
        <span className="mr-auto font-medium">Layers</span>
        {arrangeButtons.map(([label, icon, run]) => (
          <Button
            key={label}
            size="icon-xs"
            variant="ghost"
            aria-label={label}
            tooltip={label}
            disabledWhy={!run ? "Select a shape that can move this way" : undefined}
            onClick={run}
          >
            {icon}
          </Button>
        ))}
        {actions}
      </div>
      <div
        role="listbox"
        aria-label="Layers"
        aria-multiselectable
        className="min-h-0 flex-1 overflow-y-auto p-1"
        onDragOver={(e) => {
          if (!dragging) return;
          e.preventDefault();
          if (e.target === e.currentTarget) setDropAt("end");
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (dragging && dropAt) onMove(dragging, dropAt === "end" ? null : dropAt);
          setDragging(null);
          setDropAt(null);
        }}
      >
        {rows.length === 0 && <p className="px-2 py-3 text-center text-muted-fg">No layers</p>}
        {rows.map((row, i) => {
          const isPicked = selected.includes(row.id);
          const isGroup = row.open !== undefined;
          const drop = dropAt && dropAt !== "end" && dropAt.id === row.id ? dropAt.where : null;
          const depth = row.depth ?? 0;
          const ids = isPicked ? rows.filter((r) => selected.includes(r.id)) : [row];
          const lift = carryProps({
            axis: "y",
            disabled: renaming === row.id,
            count: ids.length,
            fill: (data) => {
              data.effectAllowed = "move";
              data.setData("text/plain", row.name);
            },
            onStart: () => setDragging(ids.map((r) => r.id)),
            onEnd: () => {
              setDragging(null);
              setDropAt(null);
            },
          });
          return (
            <ContextMenu key={row.id}>
              <ContextMenuTrigger
                render={
                  <div
                    role="option"
                    aria-selected={isPicked}
                    aria-expanded={row.open}
                    tabIndex={0}
                    className={cn(
                      "relative flex h-7 cursor-default items-center gap-1.5 rounded-md px-1.5 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/30",
                      isPicked ? "bg-accent text-accent-fg" : "hover:bg-accent/60",
                      (row.hidden || row.inHidden) && "text-muted-fg",
                      drop === "into" && "ring-1 ring-primary",
                      dragging?.includes(row.id) && "opacity-50",
                    )}
                    style={depth ? { paddingLeft: 6 + depth * 12 } : undefined}
                    onContextMenu={() => !isPicked && onSelect(row.id, "only")}
                    onPointerDown={(e) => {
                      if (e.button !== 0 || (e.target as HTMLElement).closest("button, input"))
                        return;
                      lift.onPointerDown(e);
                      onSelect(
                        row.id,
                        e.shiftKey ? "range" : e.metaKey || e.ctrlKey ? "toggle" : "only",
                      );
                    }}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === "F2") setRenaming(row.id);
                      else if (e.altKey && arrange && e.key === "ArrowUp") arrange.forward();
                      else if (e.altKey && arrange && e.key === "ArrowDown") arrange.backward();
                      else if (e.key === "ArrowRight" && row.open === false) onToggleOpen?.(row.id);
                      else if (e.key === "ArrowLeft" && row.open) onToggleOpen?.(row.id);
                      else if (e.key === "ArrowUp" && i > 0) {
                        onSelect(rows[i - 1]!.id, e.shiftKey ? "range" : "only");
                        (e.currentTarget.previousElementSibling as HTMLElement | null)?.focus();
                      } else if (e.key === "ArrowDown" && i < rows.length - 1) {
                        onSelect(rows[i + 1]!.id, e.shiftKey ? "range" : "only");
                        (e.currentTarget.nextElementSibling as HTMLElement | null)?.focus();
                      } else return;
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onDragStart={lift.onDragStart}
                    onDragEnd={lift.onDragEnd}
                    onDragOver={(e) => {
                      if (!dragging) return;
                      e.preventDefault();
                      e.stopPropagation();
                      const r = e.currentTarget.getBoundingClientRect();
                      const at = (e.clientY - r.top) / r.height;
                      const where = !isGroup
                        ? at < 0.5
                          ? "before"
                          : "after"
                        : at < 0.25
                          ? "before"
                          : at > 0.75 && !row.open
                            ? "after"
                            : "into";
                      setDropAt({ id: row.id, where });
                    }}
                  />
                }
              >
                {drop === "before" && (
                  <span
                    className="pointer-events-none absolute right-1 -top-px h-0.5 rounded-full bg-primary"
                    style={{ left: 4 + depth * 12 }}
                  />
                )}
                {(drop === "after" || (dropAt === "end" && i === rows.length - 1)) && (
                  <span
                    className="pointer-events-none absolute right-1 -bottom-px h-0.5 rounded-full bg-primary"
                    style={{ left: 4 + (drop ? depth * 12 : 0) }}
                  />
                )}
                {isGroup && (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={row.open ? "Collapse" : "Expand"}
                    className="-mx-1 shrink-0"
                    onClick={() => onToggleOpen?.(row.id)}
                  >
                    {row.open ? <RiArrowDownSLine /> : <RiArrowRightSLine />}
                  </Button>
                )}
                <span className="flex size-4 shrink-0 items-center justify-center text-muted-fg [&_svg]:size-3.5">
                  {row.icon}
                </span>
                {renaming === row.id ? (
                  <InlineRename
                    value={row.name}
                    onCommit={(name) => {
                      setRenaming(null);
                      onRename(row.id, name);
                    }}
                    onCancel={() => setRenaming(null)}
                  />
                ) : (
                  <span
                    className="min-w-0 flex-1 truncate"
                    onDoubleClick={() => setRenaming(row.id)}
                  >
                    {row.name}
                  </span>
                )}
                <Hint label={row.hidden ? "Show" : "Hide"}>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={row.hidden ? "Show" : "Hide"}
                    aria-pressed={row.hidden}
                    className="shrink-0"
                    onClick={() => onToggleHidden(row.id)}
                  >
                    {row.hidden ? <RiEyeOffLine /> : <RiEyeLine />}
                  </Button>
                </Hint>
              </ContextMenuTrigger>
              <ContextMenuContent>
                <ContextMenuItem onClick={() => setRenaming(row.id)}>
                  Rename
                  <ContextMenuShortcut>F2</ContextMenuShortcut>
                </ContextMenuItem>
                <ContextMenuItem onClick={() => onToggleHidden(row.id)}>
                  {row.hidden ? "Show" : "Hide"}
                </ContextMenuItem>
                {onGroup && (
                  <ContextMenuItem onClick={onGroup}>
                    Group
                    <ContextMenuShortcut>⌘G</ContextMenuShortcut>
                  </ContextMenuItem>
                )}
                {onUngroup && (
                  <ContextMenuItem onClick={onUngroup}>
                    Ungroup
                    <ContextMenuShortcut>⇧⌘G</ContextMenuShortcut>
                  </ContextMenuItem>
                )}
              </ContextMenuContent>
            </ContextMenu>
          );
        })}
      </div>
      <div className="shrink-0 border-t p-1">
        <div
          role="button"
          tabIndex={0}
          aria-pressed={background.picked}
          className={cn(
            "flex h-7 cursor-default items-center gap-1.5 rounded-md px-1.5 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/30",
            background.picked ? "bg-accent text-accent-fg" : "hover:bg-accent/60",
          )}
          onClick={background.onPick}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            background.onPick();
          }}
        >
          <span className="flex size-4 shrink-0 items-center justify-center text-muted-fg [&_svg]:size-3.5">
            <RiArtboardLine />
          </span>
          <span className="min-w-0 flex-1 truncate">Background</span>
        </div>
      </div>
    </div>
  );
}

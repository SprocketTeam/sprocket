import { RiAddLine, RiDeleteBinLine } from "@remixicon/react";
import { useRef, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Button } from "@sprocket/ui/chrome/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { Hint } from "../../../ui/Hint.tsx";
import { ImageBrowser } from "../../../ui/ImageBrowser.tsx";
import { InlineRename } from "../../../ui/InlineRename.tsx";
import { ImagePick } from "./ImagePick.tsx";
import { DROPPING, EVENT_ROW, IMAGE_ROW, type LaneDrop } from "./lanes.ts";

const ROW_DRAG_TYPE = "application/x-sprocket-timeline-row";

/** The rows' names beside the lanes, with what each row can add. */
export function TimelineLabels({
  layers,
  drop,
  onAddEvent,
  onAddFrames,
  onAddLayer,
  onAddKey,
  onRenameLayer,
  onDeleteLayer,
  onMoveLayer,
}: {
  layers: string[];
  drop: LaneDrop;
  onAddEvent: () => void;
  onAddFrames: (refs: string[]) => void;
  onAddLayer: () => void;
  onAddKey: (layer: number, ref: string) => void;
  onRenameLayer: (layer: number, name: string) => void;
  onDeleteLayer: (layer: number) => void;
  /** `to` is a slot between rows, counted before the move. */
  onMoveLayer: (from: number, to: number) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const dragged = useRef<number | null>(null);
  const [slot, setSlot] = useState<number | null>(null);

  const moveBy = (n: number, by: -1 | 1) => {
    const to = n + by;
    if (to < 0 || to >= layers.length) return;
    onMoveLayer(n, by < 0 ? to : to + 1);
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>(`[data-row="${to}"]`)?.focus(),
    );
  };

  return (
    <div ref={root}>
      <div className={cn(EVENT_ROW, "border-b")}>
        <AddRow onClick={onAddEvent}>Event</AddRow>
      </div>
      <div
        className={cn(IMAGE_ROW, DROPPING, "flex items-center gap-1 border-b px-2")}
        {...drop("label:image")}
      >
        <ImageBrowser
          label="Add Frames"
          value=""
          multiple
          onChange={(ref) => onAddFrames([ref])}
          onPickMany={onAddFrames}
          className="size-6"
        />
        <span className="min-w-0 flex-1 truncate">Image</span>
        <ImagePick label="Add Frame" onPick={(ref) => ref && onAddFrames([ref])} />
      </div>
      {layers.map((name, n) => {
        const on = drop(`label:layer:${n}`);
        const line = slot === n ? "top" : slot === n + 1 && n === layers.length - 1 ? "bottom" : "";
        return (
          <ContextMenu key={n}>
            <ContextMenuTrigger
              render={
                <div
                  data-row={n}
                  tabIndex={0}
                  draggable
                  {...on}
                  className={cn(
                    IMAGE_ROW,
                    DROPPING,
                    "group relative flex items-center gap-1 border-b px-2 outline-none focus-visible:bg-accent/60",
                  )}
                  onDragStart={(e) => {
                    if ((e.target as HTMLElement).closest("input")) return e.preventDefault();
                    dragged.current = n;
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData(ROW_DRAG_TYPE, String(n));
                  }}
                  onDragEnd={() => {
                    dragged.current = null;
                    setSlot(null);
                  }}
                  onDragOver={(e) => {
                    const from = dragged.current;
                    if (from === null) return on.onDragOver?.(e);
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    const box = e.currentTarget.getBoundingClientRect();
                    const next = e.clientY > box.top + box.height / 2 ? n + 1 : n;
                    setSlot(next === from || next === from + 1 ? null : next);
                  }}
                  onDrop={(e) => {
                    const from = dragged.current;
                    if (from === null) return on.onDrop?.(e);
                    e.preventDefault();
                    if (slot !== null) onMoveLayer(from, slot);
                    dragged.current = null;
                    setSlot(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown"))
                      moveBy(n, e.key === "ArrowUp" ? -1 : 1);
                    else if (e.key === "Delete" || e.key === "Backspace") onDeleteLayer(n);
                    else return;
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                />
              }
            >
              <ImageBrowser
                label="Add Image at Playhead"
                value=""
                allowNone
                onChange={(ref) => onAddKey(n, ref)}
                className="size-6"
              />
              <LayerName name={name} onRename={(next) => onRenameLayer(n, next)} />
              <ImagePick
                label="Add Image at Playhead"
                allowNone
                onPick={(ref) => onAddKey(n, ref)}
              />
              <Hint label="Delete Layer">
                <Button
                  size="icon-xs"
                  variant="ghost"
                  className="text-muted-fg"
                  aria-label={`Delete ${name}`}
                  onClick={() => onDeleteLayer(n)}
                >
                  <RiDeleteBinLine />
                </Button>
              </Hint>
              {line && (
                <span
                  className={cn(
                    "pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-info",
                    line === "top" ? "-top-px" : "-bottom-px",
                  )}
                />
              )}
            </ContextMenuTrigger>
            <ContextMenuContent>
              <ContextMenuItem
                disabledWhy={n === 0 ? "It's already first" : undefined}
                onClick={() => moveBy(n, -1)}
              >
                Move Up <ContextMenuShortcut>⌥↑</ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem
                disabledWhy={n === layers.length - 1 ? "It's already last" : undefined}
                onClick={() => moveBy(n, 1)}
              >
                Move Down <ContextMenuShortcut>⌥↓</ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem onClick={() => onDeleteLayer(n)}>
                Delete <ContextMenuShortcut>⌫</ContextMenuShortcut>
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>
        );
      })}
      <div className={cn(EVENT_ROW, DROPPING, "border-b")} {...drop("label:add-layer")}>
        <AddRow onClick={onAddLayer}>Layer</AddRow>
      </div>
    </div>
  );
}

function LayerName({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  if (!editing)
    return (
      <span className="min-w-0 flex-1 truncate" onDoubleClick={() => setEditing(true)}>
        {name}
      </span>
    );
  return (
    <InlineRename
      value={name}
      aria-label="Layer name"
      onCommit={(next) => {
        onRename(next);
        setEditing(false);
      }}
      onCancel={() => setEditing(false)}
    />
  );
}

/** An add row under a group: the whole row is the button. */
function AddRow({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <Button
      variant="ghost"
      className="size-full justify-start rounded-none px-2 text-muted-fg"
      onClick={onClick}
    >
      <RiAddLine /> {children}
    </Button>
  );
}

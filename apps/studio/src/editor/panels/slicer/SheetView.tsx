import { useRef, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { createRequest } from "../../../extensions/requests.ts";
import { gridCells, type Grid, type Rect } from "../../../project/sheetCutter.ts";
import { BoxHandles } from "@sprocket/ui/chrome/box-handles";
import { useCanvasDrags } from "@sprocket/ui/hooks/use-canvas-drags";
import { useView } from "@sprocket/ui/hooks/use-canvas-view";
import type { Box } from "@sprocket/ui/lib/canvas-box";
import { stepMove } from "@sprocket/ui/lib/canvas-move";
import { resizeKey, type Resized } from "@sprocket/ui/lib/canvas-resize";
import { px, type CanvasView } from "@sprocket/ui/lib/canvas-view";
import { CanvasFrame, ZoomControls } from "../CanvasFrame.tsx";
import { useEngagedKeys } from "../useEngagedKeys.ts";
import { cellKey, firstCell, gridFrom, keepIn } from "./slices.ts";

/** What a drag on the sheet shows until it ends. */
interface Draft {
  grid?: Grid;
  /** The free boxes, with the one being changed or drawn. */
  boxes?: Rect[];
  label: Rect | string;
}

/** The sheet with its cells over it. */
export function SheetView({
  view,
  url,
  width,
  height,
  cells,
  numbers,
  picking,
  grid,
  onGrid,
  boxes,
  onBoxes,
  picked,
  onPicked,
  onCell,
  onPick,
}: {
  view: CanvasView;
  url: string;
  width: number;
  height: number;
  cells: Rect[];
  /** Each kept cell's place among the frames, by its key. */
  numbers: ReadonlyMap<string, number>;
  /** The next click picks the background color. */
  picking: boolean;
  /** Set when the first cell's handles change the grid. */
  grid: Grid | undefined;
  onGrid: (grid: Grid) => void;
  /** Set when the cells are boxes to draw, move, and resize one by one. */
  boxes: Rect[] | undefined;
  onBoxes: (boxes: Rect[]) => void;
  picked: number | null;
  onPicked: (i: number | null) => void;
  onCell: (i: number) => void;
  onPick: (x: number, y: number) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [draft] = useState(() => createRequest<Draft | null>(null));
  const drags = useCanvasDrags();
  const pixelated = useView(view, (v) => v.zoom >= 2);
  const at = (p: { x: number; y: number }) => view.toCanvas(p.x, p.y);

  const changeBox = (i: number, box: Rect) => boxes!.map((b, j) => (j === i ? box : b));
  // A box or the grid's first cell as a drag or a key has it, shown or kept.
  const show = (box: Rect, label: Draft["label"] = box) =>
    draft.set(
      grid ? { grid: gridFrom(grid, box), label } : { boxes: changeBox(picked!, box), label },
    );
  const keep = (box: Rect) =>
    grid ? onGrid(gridFrom(grid, box)) : onBoxes(changeBox(picked!, box));
  const fit = (box: Box) => keepIn(box, width, height);
  const sizing = {
    toCanvas: view.toCanvas,
    bounds: { width, height },
    fit,
    onEnd: () => draft.set(null),
    say: (box: Box) => `${box.w} by ${box.h}`,
  };
  const resizing = () => ({
    ...sizing,
    box: grid ? firstCell(grid) : boxes![picked!]!,
    onStep: ({ box }: Resized) => show(box),
    onResize: ({ box }: Resized) => keep(box),
  });
  /** How to move a box or the first cell, in whole pixels and never off the sheet. */
  const moving = (start: Rect, showAt: typeof show, keepAt: typeof keep) => {
    const to = (dx: number, dy: number) => fit({ ...start, x: start.x + dx, y: start.y + dy });
    return {
      toCanvas: view.toCanvas,
      land: ({ dx, dy }: { dx: number; dy: number }) => {
        const box = to(dx, dy);
        return { dx: box.x - start.x, dy: box.y - start.y };
      },
      onStep: ({ dx, dy }: { dx: number; dy: number }) => {
        const box = to(dx, dy);
        showAt(box, `${box.x}, ${box.y}`);
      },
      onMove: ({ dx, dy }: { dx: number; dy: number }) => keepAt(to(dx, dy)),
      say: (dx: number, dy: number) => {
        const box = to(dx, dy);
        return `Moved to ${box.x}, ${box.y}`;
      },
    };
  };

  const dragSpacing = (e: React.PointerEvent<HTMLElement>, across: boolean) => {
    if (e.button !== 0 || !grid) return;
    e.stopPropagation();
    drags.follow(e, {
      onMove: ({ x, y }) => {
        const p = at({ x, y });
        const gap = Math.max(
          0,
          Math.round(across ? p.x - grid.offsetX - grid.width : p.y - grid.offsetY - grid.height),
        );
        draft.set({
          grid: { ...grid, ...(across ? { spacingX: gap } : { spacingY: gap }) },
          label: `${gap} px`,
        });
      },
      onEnd: ({ canceled }) => {
        const now = draft.get()?.grid;
        draft.set(null);
        if (!canceled && now) onGrid(now);
      },
    });
  };

  const press = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const from = at({ x: e.clientX, y: e.clientY });
    const cell = { x: Math.floor(from.x), y: Math.floor(from.y) };
    const inSheet = cell.x >= 0 && cell.y >= 0 && cell.x < width && cell.y < height;
    if (picking) {
      if (inSheet) onPick(cell.x, cell.y);
      return;
    }
    const i = cells.findLastIndex(
      (c) => from.x >= c.x && from.x < c.x + c.w && from.y >= c.y && from.y < c.y + c.h,
    );
    if (boxes) {
      onPicked(i >= 0 ? i : null);
      const start = boxes[i];
      if (start) {
        const change = (box: Rect) => changeBox(i, box);
        return drags.move(e, {
          ...moving(
            start,
            (box, label) => draft.set({ boxes: change(box), label: label ?? box }),
            (box) => onBoxes(change(box)),
          ),
          onEnd: () => draft.set(null),
        });
      }
      return drags.draw(e, from, {
        ...sizing,
        onStep: ({ box }) => draft.set({ boxes: [...boxes, box], label: box }),
        onResize: ({ box }) => {
          onBoxes([...boxes, box]);
          onPicked(boxes.length);
        },
      });
    }
    if (!grid) {
      if (i >= 0) onCell(i);
      return;
    }
    drags.move(e, {
      ...moving(firstCell(grid), show, keep),
      onEnd: ({ moved, canceled }) => {
        draft.set(null);
        if (!moved && !canceled && i >= 0) onCell(i);
      },
    });
  };

  const engage = useEngagedKeys(root, (e) => {
    if (drags.isDragging()) return;
    const by = e.shiftKey ? 10 : 1;
    const dx = e.key === "ArrowLeft" ? -by : e.key === "ArrowRight" ? by : 0;
    const dy = e.key === "ArrowUp" ? -by : e.key === "ArrowDown" ? by : 0;
    const box = boxes && picked !== null ? boxes[picked] : undefined;
    // Arrows on a handle resize.
    if ((e.target as HTMLElement).dataset?.resizeHandle && /^(Arrow|Home|End|Page)/.test(e.key))
      return;
    if (e.shiftKey && e.code === "Digit1") view.fit();
    else if (e.metaKey || e.ctrlKey || e.altKey) return;
    else if (box && (e.key === "Delete" || e.key === "Backspace")) {
      onBoxes(boxes!.filter((_, i) => i !== picked));
      onPicked(null);
    } else if ((box || grid) && (dx || dy))
      stepMove(dx, dy, moving(box ?? firstCell(grid!), show, keep));
    else if (e.key === "Escape" && picked !== null) onPicked(null);
    else return;
    e.preventDefault();
    e.stopPropagation();
  });

  return (
    <div
      ref={root}
      className="relative flex min-w-0 flex-1"
      onFocusCapture={engage}
      onPointerDownCapture={engage}
    >
      <CanvasFrame
        view={view}
        onCancel={drags.cancel}
        className={picking || boxes ? "cursor-crosshair" : "cursor-default"}
        onPointerDown={press}
      >
        <div
          className="relative"
          style={{
            width: px(width),
            height: px(height),
            backgroundImage: "repeating-conic-gradient(var(--muted) 0 25%, transparent 0 50%)",
            backgroundSize: "16px 16px",
          }}
        >
          <img
            src={url}
            alt=""
            draggable={false}
            className="pointer-events-none absolute inset-0 size-full max-w-none"
            style={{ imageRendering: pixelated ? "pixelated" : undefined }}
          />
          <Cells
            view={view}
            draft={draft}
            width={width}
            height={height}
            cells={cells}
            numbers={numbers}
            picked={picked}
          />
        </div>
        <CellHandles
          view={view}
          draft={draft}
          grid={picking ? undefined : grid}
          box={picking || picked === null ? undefined : boxes?.[picked]}
          onPress={(handle, e) => drags.resize(e, handle, resizing())}
          onKey={(handle, e) => resizeKey(e, handle, resizing())}
          onSpacing={dragSpacing}
        />
      </CanvasFrame>
      <div className="absolute right-2 bottom-2 z-20 flex items-center gap-0.5 rounded-md border bg-background p-0.5 text-2xs shadow-sm">
        <span className="px-1 text-muted-fg tabular-nums">
          {width}×{height}
        </span>
        <ZoomControls view={view} />
      </div>
    </div>
  );
}

interface DraftStore {
  useValue: () => Draft | null;
}

/** The cells' outlines and numbers. Only this follows a drag. */
function Cells({
  view,
  draft,
  width,
  height,
  cells: saved,
  numbers,
  picked,
}: {
  view: CanvasView;
  draft: DraftStore;
  width: number;
  height: number;
  cells: Rect[];
  numbers: ReadonlyMap<string, number>;
  picked: number | null;
}) {
  const live = draft.useValue();
  const cells = live?.boxes ?? (live?.grid ? gridCells(width, height, live.grid) : saved);
  const smallest = cells.reduce((n, c) => Math.min(n, c.w, c.h), Infinity);
  const roomy = useView(view, (v) => smallest * v.zoom >= 16);
  return (
    <svg
      className="pointer-events-none absolute inset-0 size-full overflow-visible"
      viewBox={`0 0 ${width} ${height}`}
    >
      {cells.map((c, i) => {
        const number = numbers.get(cellKey(c));
        // While it's dragged, every cell counts until the drag ends.
        const out = !live && number === undefined;
        return (
          <g key={i}>
            <rect
              x={c.x}
              y={c.y}
              width={c.w}
              height={c.h}
              vectorEffect="non-scaling-stroke"
              className={cn(
                out ? "fill-background/60 stroke-muted-fg" : "fill-transparent stroke-info",
                i === picked && "fill-info/15",
              )}
              strokeWidth={1}
              strokeDasharray={out ? "3 2" : undefined}
            />
            {!live && number !== undefined && roomy && (
              <text
                x={c.x}
                y={c.y}
                className="fill-info font-mono select-none"
                style={{
                  fontSize: "calc(9px / var(--zoom))",
                  transform: "translate(calc(2px / var(--zoom)), calc(10px / var(--zoom)))",
                }}
              >
                {number}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** Handles on the grid's first cell and the gaps beside it, or on the picked box. */
function CellHandles({
  view,
  draft,
  grid: savedGrid,
  box: savedBox,
  onPress,
  onKey,
  onSpacing,
}: {
  view: CanvasView;
  draft: DraftStore;
  grid: Grid | undefined;
  box: Rect | undefined;
  onSpacing: (e: React.PointerEvent<HTMLElement>, across: boolean) => void;
} & Pick<React.ComponentProps<typeof BoxHandles>, "onPress" | "onKey">) {
  const live = draft.useValue();
  const grid = live?.grid ?? savedGrid;
  const label =
    live && (typeof live.label === "string" ? live.label : `${live.label.w}×${live.label.h}`);
  const box = grid
    ? firstCell(grid)
    : live && typeof live.label !== "string"
      ? live.label
      : savedBox;
  if (!box) return null;
  return (
    <>
      {(!live || grid) && <BoxHandles view={view} box={box} onPress={onPress} onKey={onKey} />}
      {grid &&
        ([true, false] as const).map((across) => (
          <span
            key={String(across)}
            role="separator"
            aria-label={across ? "Spacing between columns" : "Spacing between rows"}
            className={cn(
              "absolute z-10 touch-none rounded-full border border-info bg-white after:absolute after:-inset-1.5 pointer-coarse:after:-inset-3",
              across
                ? "h-4 w-1.5 -translate-y-1/2 cursor-col-resize"
                : "h-1.5 w-4 -translate-x-1/2 cursor-row-resize",
            )}
            style={
              across
                ? {
                    left: px(box.x + box.w + grid.spacingX),
                    top: px(box.y + box.h * 0.75),
                    marginLeft: 6,
                  }
                : {
                    left: px(box.x + box.w * 0.75),
                    top: px(box.y + box.h + grid.spacingY),
                    marginTop: 6,
                  }
            }
            onPointerDown={(e) => onSpacing(e, across)}
          />
        ))}
      {label && (
        <span
          className="pointer-events-none absolute z-20 mt-1.5 rounded-sm bg-info px-1 text-2xs leading-4 whitespace-nowrap text-background tabular-nums"
          style={{ left: px(box.x), top: px(box.y + box.h) }}
        >
          {label}
        </span>
      )}
    </>
  );
}

import { RiDropLine } from "@remixicon/react";
import { useMemo, useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { Switch } from "@sprocket/ui/chrome/switch";
import { Tabs, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { ValueInput } from "@sprocket/ui/value-input";
import { ANCHORS, type Asset } from "../../../project/model.ts";
import {
  cornerBackground,
  cropFrame,
  detectGrid,
  findIslands,
  gridCells,
  gridOfCount,
  isBlank,
  layoutFrames,
  type Grid,
  type Pixels,
  type Rect,
  type Rgb,
} from "../../../project/sheetCutter.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { useCanvasView } from "@sprocket/ui/hooks/use-canvas-view";
import { Num, Pair, Row } from "./fields.tsx";
import { MakeFrames } from "./MakeFrames.tsx";
import { SheetView } from "./SheetView.tsx";
import { cellKey, inOrder, keepIn, type SliceMode as Mode } from "./slices.ts";
import { SliceStrip } from "./SliceStrip.tsx";

const PLAIN_GRID: Grid = {
  width: 32,
  height: 32,
  offsetX: 0,
  offsetY: 0,
  spacingX: 0,
  spacingY: 0,
};

const hex = (c: Rgb) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;

const uniqueCells = (cells: Rect[]) => [...new Map(cells.map((c) => [cellKey(c), c])).values()];

export function SliceMode({ asset, url, pixels }: { asset: Asset; url: string; pixels: Pixels }) {
  const { width, height } = pixels;
  const [background, setBackground] = useState<Rgb | null>(() => cornerBackground(pixels));
  const [alpha, setAlpha] = useState(0);
  const empty = useMemo(() => ({ alpha, background }), [alpha, background]);
  const [mode, setMode] = useState<Mode>("size");
  const detected = () => detectGrid(pixels, empty);
  const [grid, setGrid] = useState<Grid>(() => detected() ?? PLAIN_GRID);
  const [count, setCount] = useState({ columns: 4, rows: 1 });
  const [merge, setMerge] = useState(2);
  const [minSize, setMinSize] = useState(4);
  const [boxes, setBoxes] = useState<Rect[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [sameSize, setSameSize] = useState(true);
  const [anchor, setAnchor] = useState("bottom");
  const [left, setLeft] = useState<{ key: string; out: Set<number> }>();
  const [order, setOrder] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [fps, setFps] = useState(8);
  const view = useCanvasView({ width, height }, { max: 64 });

  const cells: Rect[] = useMemo(() => {
    if (mode === "free") return boxes;
    if (mode === "find") return findIslands(pixels, { alpha, background, merge, minSize });
    const g = mode === "size" ? grid : gridOfCount(width, height, count.columns, count.rows);
    return gridCells(width, height, g);
  }, [mode, boxes, grid, count, merge, minSize, alpha, background, pixels, width, height]);

  // New cells start with the blank ones left out; clicks change that until the cells change.
  const cellsKey = useMemo(() => cells.map(cellKey).join(), [cells]);
  const out = useMemo(() => {
    if (mode === "free") return new Set<number>();
    if (left?.key === cellsKey) return left.out;
    return new Set(cells.flatMap((c, i) => (isBlank(pixels, c, empty) ? [i] : [])));
  }, [mode, left, cellsKey, cells, pixels, empty]);
  const toggle = (i: number) => {
    const next = new Set(out);
    if (!next.delete(i)) next.add(i);
    setLeft({ key: cellsKey, out: next });
  };
  const kept = useMemo(
    () => inOrder(uniqueCells(cells.filter((_, i) => !out.has(i))), order),
    [cells, out, order],
  );
  const cuts = useMemo(() => layoutFrames(kept, sameSize, anchor), [kept, sameSize, anchor]);
  const frames = useMemo(
    () => cuts.map((c) => cropFrame(pixels, c, background)),
    [cuts, pixels, background],
  );
  const keys = useMemo(() => kept.map(cellKey), [kept]);
  const numbers = useMemo(() => new Map(keys.map((key, i) => [key, i + 1])), [keys]);

  // Free starts from the cells there are, so only the ones that are off need work.
  const pickMode = (next: Mode) => {
    if (next === "free" && mode !== "free") setBoxes(kept);
    setPicked(null);
    setMode(next);
  };

  const pickBackground = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    const d = pixels.data;
    setBackground(d[i + 3]! < 255 ? null : [d[i]!, d[i + 1]!, d[i + 2]!]);
    setPicking(false);
  };

  return (
    <div className="@container flex size-full min-h-0 flex-col">
      <div className="flex min-h-0 flex-1">
        <SheetView
          view={view}
          url={url}
          width={width}
          height={height}
          cells={cells}
          numbers={numbers}
          picking={picking}
          grid={mode === "size" ? grid : undefined}
          onGrid={setGrid}
          boxes={mode === "free" ? boxes : undefined}
          onBoxes={setBoxes}
          picked={picked}
          onPicked={setPicked}
          onCell={toggle}
          onPick={pickBackground}
        />
        <aside className="flex w-52 shrink-0 flex-col border-l bg-card text-xs @3xl:w-64">
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
            <Tabs value={mode} onValueChange={(v) => pickMode(v as Mode)}>
              <TabsList variant="segmented" className="w-full">
                <TabsTrigger value="size" className="flex-1">
                  Size
                </TabsTrigger>
                <TabsTrigger value="count" className="flex-1">
                  Count
                </TabsTrigger>
                <TabsTrigger value="find" className="flex-1">
                  Find
                </TabsTrigger>
                <TabsTrigger value="free" className="flex-1">
                  Free
                </TabsTrigger>
              </TabsList>
            </Tabs>

            {mode === "size" && (
              <>
                <Pair
                  label="Size"
                  a={grid.width}
                  b={grid.height}
                  min={1}
                  onA={(v) => setGrid({ ...grid, width: v })}
                  onB={(v) => setGrid({ ...grid, height: v })}
                />
                <Pair
                  label="Offset"
                  a={grid.offsetX}
                  b={grid.offsetY}
                  min={0}
                  onA={(v) => setGrid({ ...grid, offsetX: v })}
                  onB={(v) => setGrid({ ...grid, offsetY: v })}
                />
                <Pair
                  label="Spacing"
                  a={grid.spacingX}
                  b={grid.spacingY}
                  min={0}
                  onA={(v) => setGrid({ ...grid, spacingX: v })}
                  onB={(v) => setGrid({ ...grid, spacingY: v })}
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const found = detected();
                    if (found) setGrid(found);
                  }}
                >
                  Detect Grid
                </Button>
              </>
            )}
            {mode === "count" && (
              <Pair
                label="Columns, rows"
                a={count.columns}
                b={count.rows}
                min={1}
                onA={(v) => setCount({ ...count, columns: v })}
                onB={(v) => setCount({ ...count, rows: v })}
              />
            )}
            {mode === "find" && (
              <>
                <Row label="Join within">
                  <Num value={merge} min={0} onChange={setMerge} />
                </Row>
                <Row label="Smallest">
                  <Num value={minSize} min={1} onChange={setMinSize} />
                </Row>
                <Row label="Alpha cutoff">
                  <Num value={alpha} min={0} max={254} onChange={setAlpha} />
                </Row>
              </>
            )}

            {mode === "free" && (
              <div className="grid grid-cols-2 gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    // Like the last one, just below it, or a square to start from.
                    const last = boxes.at(-1) ?? { x: 0, y: 0, w: 32, h: 0 };
                    const box = { ...last, y: last.y + last.h, h: last.h || 32 };
                    setBoxes([...boxes, keepIn(box, width, height)]);
                    setPicked(boxes.length);
                  }}
                >
                  Add Frame
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabledWhy={!boxes.length ? "There are no frames" : undefined}
                  onClick={() => {
                    setBoxes([]);
                    setPicked(null);
                  }}
                >
                  Clear All
                </Button>
              </div>
            )}

            <Row label="Background">
              <div className="flex items-center gap-1">
                {background ? (
                  <Hint label="Clear">
                    <button
                      type="button"
                      aria-label={`Background ${hex(background)}, clear`}
                      className="size-6 rounded-sm border"
                      style={{ backgroundColor: hex(background) }}
                      onClick={() => setBackground(null)}
                    />
                  </Hint>
                ) : (
                  <span className="text-muted-fg">None</span>
                )}
                <Hint label="Pick from the sheet">
                  <Button
                    size="icon-sm"
                    variant={picking ? "secondary" : "ghost"}
                    aria-label="Pick background"
                    aria-pressed={picking}
                    onClick={() => setPicking(!picking)}
                  >
                    <RiDropLine />
                  </Button>
                </Hint>
              </div>
            </Row>

            <div className="border-t" />
            <Row label="Same size frames">
              <Switch checked={sameSize} onCheckedChange={setSameSize} />
            </Row>
            {sameSize && (
              <Row label="Place by">
                <ValueInput
                  aria-label="Place by"
                  value={anchor}
                  options={ANCHORS}
                  onCommit={setAnchor}
                  inputClassName="font-sans"
                />
              </Row>
            )}
            <p className="text-muted-fg">
              {cells.length === 0
                ? mode === "free"
                  ? "Drag on the sheet to draw a frame."
                  : "No frames: change the settings."
                : mode === "free"
                  ? `${kept.length} ${kept.length === 1 ? "frame" : "frames"}`
                  : `${kept.length} of ${cells.length} frames. Click a cell to leave it out or put it back.`}
            </p>
          </div>
          <MakeFrames asset={asset} frames={frames} cuts={cuts} fps={fps} />
        </aside>
      </div>
      <SliceStrip frames={frames} keys={keys} onOrder={setOrder} fps={fps} onFps={setFps} />
    </div>
  );
}

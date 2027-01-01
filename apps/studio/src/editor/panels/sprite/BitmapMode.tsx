import {
  RiAddLine,
  RiArtboardLine,
  RiBrushLine,
  RiCheckboxBlankCircleLine,
  RiCheckboxBlankLine,
  RiClockwise2Line,
  RiDeleteBinLine,
  RiDragMove2Line,
  RiEraserLine,
  RiFileCopyLine,
  RiFlipHorizontalLine,
  RiFlipVerticalLine,
  RiGridLine,
  RiHand,
  RiImageLine,
  RiPaintFill,
  RiSipLine,
  RiSubtractLine,
  RiText,
  RiCropLine,
} from "@remixicon/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Button } from "@sprocket/ui/chrome/button";
import { parseCssColor } from "@sprocket/ui/lib/css-color";
import { ValueInput } from "@sprocket/ui/value-input";
import { createRequest } from "../../../extensions/requests.ts";
import { newId } from "../../../id";
import { formatSize, MAX_IMAGE_SIZE, putAssetBytes } from "../../../project/assets.ts";
import type { Asset } from "../../../project/model.ts";
import {
  angleEnd,
  boxOf,
  clearBox,
  composite,
  copyPixels,
  ellipse,
  extract,
  flipped,
  hexOf,
  paste,
  pixelAt,
  rectangle,
  rgbaOf,
  smartFill,
  squareEnd,
  Stroke,
  type Rgba,
} from "../../../project/paint.ts";
import { textBox } from "../../../project/vector.ts";
import type { PngImage } from "../../../project/png.ts";
import { makePixels, type Pixels } from "../../../project/sheetCutter.ts";
import { store } from "../../../project/store.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { IconLabel } from "../../../ui/IconLabel.tsx";
import { BoxHandles } from "@sprocket/ui/chrome/box-handles";
import { ZoomButtons } from "@sprocket/ui/chrome/canvas-frame";
import { ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import { useCanvasDrags } from "@sprocket/ui/hooks/use-canvas-drags";
import { useCanvasView } from "@sprocket/ui/hooks/use-canvas-view";
import { clipBox, union, wholeBox, type Box } from "@sprocket/ui/lib/canvas-box";
import type { DragEnd } from "@sprocket/ui/lib/canvas-host";
import { stepMove } from "@sprocket/ui/lib/canvas-move";
import { resizeKey, type Resized } from "@sprocket/ui/lib/canvas-resize";
import { px } from "@sprocket/ui/lib/canvas-view";
import { CanvasFrame } from "../CanvasFrame.tsx";
import { MAX_SHEET_SIDE } from "../slicer/sheetImage.ts";
import { pngBlob } from "./bitmapImage.ts";
import { BitmapOptions } from "./BitmapOptions.tsx";
import { CanvasSize } from "./CanvasSize.tsx";
import { CanvasText, TypingKeys } from "./CanvasText.tsx";
import { CheckerToggle } from "./CheckerToggle.tsx";
import { CropDialog } from "./CropDialog.tsx";
import { LayersPanel, type Arrange } from "./LayersPanel.tsx";
import { OnionSkin } from "./OnionSkin.tsx";
import { showImage } from "./pickedImage.ts";
import { colorsOf, drawLayers, rotated, scaledPixels } from "./pixels.ts";
import { SpriteLayout, type ToolInfo } from "./SpriteLayout.tsx";
import { BoxAt, CanvasEdge, DragLabel, GridLines, Picture } from "./Stage.tsx";
import { activeSprite, usedColor, type SpriteActions } from "./spriteSession.ts";
import { Swatches } from "./Swatches.tsx";
import { textPixels } from "./textPixels.ts";
import {
  bitmapStyles,
  remember,
  setBitmapStyle,
  spriteSession,
  type BitmapStyle,
  type BitmapTool,
} from "./toolStyles.ts";

type Tool = "select" | "picker" | "hand" | "canvas" | BitmapTool;

const TOOLS: ToolInfo<Tool>[] = [
  { tool: "select", label: "Select", key: "V", icon: <RiDragMove2Line /> },
  { tool: "hand", label: "Pan", key: "H", icon: <RiHand /> },
  { tool: "brush", label: "Brush", key: "B", icon: <RiBrushLine /> },
  { tool: "eraser", label: "Eraser", key: "E", icon: <RiEraserLine /> },
  { tool: "fill", label: "Fill", key: "G", icon: <RiPaintFill /> },
  { tool: "line", label: "Line", key: "L", icon: <RiSubtractLine className="-rotate-45" /> },
  { tool: "rectangle", label: "Rectangle", key: "R", icon: <RiCheckboxBlankLine /> },
  { tool: "ellipse", label: "Ellipse", key: "O", icon: <RiCheckboxBlankCircleLine /> },
  { tool: "text", label: "Text", key: "T", icon: <RiText /> },
  { tool: "picker", label: "Pick Color", key: "I", icon: <RiSipLine /> },
  { tool: "canvas", label: "Canvas Size", key: "C", icon: <RiArtboardLine /> },
];

const GRIDS = [
  { label: "Off", size: 0 },
  { label: "Pixels", size: 1 },
  { label: "8 px", size: 8 },
  { label: "16 px", size: 16 },
  { label: "32 px", size: 32 },
];

const SWATCHES = 20;

interface Layer {
  id: string;
  name: string;
  visible: boolean;
  pixels: Pixels;
}

type LayerInfo = Omit<Layer, "pixels">;

/** What a selection lifted: moving it again moves only this, not what it was put down on. */
interface Lifted {
  pieces: { layer: Layer; base: Pixels; pixels: Pixels }[];
}

/** What a drag shows until it ends. */
interface Draft {
  selection?: Box | null;
  canvas?: Box;
}

type Cell = { x: number; y: number };

// Layers live in a ref, painted in place between saves.
function setPixels(layer: Layer, next: Pixels) {
  layer.pixels = next;
}

const isPaint = (t: Tool): t is BitmapTool =>
  t !== "select" && t !== "picker" && t !== "hand" && t !== "canvas";

function layersOf(image: PngImage): { layers: Layer[]; active: string } {
  if (image.stack)
    return {
      layers: image.stack.layers.map((l) => ({ ...l, pixels: copyPixels(l.pixels) })),
      active: image.stack.active,
    };
  const id = newId();
  return {
    layers: [{ id, name: "Layer 1", visible: true, pixels: copyPixels(image.pixels) }],
    active: id,
  };
}

const infoOf = (layers: Layer[]): LayerInfo[] =>
  layers.map(({ id, name, visible }) => ({ id, name, visible }));

const sameBox = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

const inside = (box: Box | null, { x, y }: Cell) =>
  !!box && x >= box.x && y >= box.y && x < box.x + box.w && y < box.y + box.h;

export function BitmapMode({
  asset,
  image,
  imageId,
}: {
  asset: Asset;
  image: PngImage;
  /** The asset id `image` was read from. */
  imageId: string;
}) {
  const [canvasSize, setCanvasSize] = useState({
    width: image.pixels.width,
    height: image.pixels.height,
  });
  const { width, height } = canvasSize;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [first] = useState(() => layersOf(image));
  const layers = useRef<Layer[]>(first.layers);
  const [layerInfo, setLayerInfo] = useState<LayerInfo[]>(() => infoOf(first.layers));
  const [active, setActive] = useState(first.active);
  // The layers the selection moves together; `active` is the one painted on.
  const [pickedLayers, setPickedLayers] = useState<string[]>([first.active]);
  const saving = useRef(Promise.resolve());
  const pending = useRef(0);
  const soon = useRef(0);
  const current = useRef(asset);
  // The asset id the layers on screen are (or are ahead of): its reload is skipped.
  const shownId = useRef<string | null>(imageId);
  useEffect(() => {
    current.current = asset;
  });
  const [tool, setTool] = useState<Tool>("brush");
  const [styles, setStyles] = useState(() => ({ ...bitmapStyles }));
  const [selection, setSelectionState] = useState<Box | null>(null);
  const lifted = useRef<Lifted | null>(null);
  const [draft] = useState(() => createRequest<Draft | null>(null));
  const [hover] = useState(() => createRequest<Cell | null>(null));
  const [problem, setProblem] = useState("");
  const [grid, setGrid] = useState(spriteSession.grid);
  const [typing, setTyping] = useState<{ x: number; y: number; text: string } | null>(null);
  const [colors, setColors] = useState<string[]>([]);
  const view = useCanvasView({ width, height });
  const drags = useCanvasDrags();
  /** The picture as it was when Crop opened. */
  const [cropping, setCropping] = useState<string | null>(null);

  const setSelection = (box: Box | null) => {
    lifted.current = null;
    setSelectionState(box);
  };
  const style: BitmapStyle | null = isPaint(tool) ? styles[tool] : null;
  const setStyle = (patch: Partial<BitmapStyle>, t: Tool = tool) => {
    if (!isPaint(t)) return;
    setBitmapStyle(t, { ...bitmapStyles[t], ...patch });
    setStyles({ ...bitmapStyles });
  };

  const layerNow = () => layers.current.find((l) => l.id === active) ?? layers.current[0]!;
  const shownLayers = () => layers.current.filter((l) => l.visible).map((l) => l.pixels);
  const visiblePixels = () => {
    const shown = shownLayers();
    const { width, height } = layers.current[0]!.pixels;
    return shown.length === 1 ? shown[0]! : composite(shown, width, height);
  };

  const draw = (part?: Box) => {
    const el = canvas.current;
    if (el) drawLayers(el, shownLayers(), layers.current[0]!.pixels, part);
  };

  // The swatches follow the picture once painting pauses.
  const recount = () => setColors(colorsOf(visiblePixels(), SWATCHES));
  useEffect(() => {
    const timer = setTimeout(recount, 300);
    return () => clearTimeout(timer);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [imageId, asset.id]);

  // A picture loaded from outside (another image, Undo) replaces the layers. Our own saves come
  // back under the id we just wrote, and the layers are already that or ahead of it.
  useEffect(() => {
    if (pending.current > 0 || imageId === shownId.current) return;
    shownId.current = imageId;
    drags.cancel();
    const next = layersOf(image);
    layers.current = next.layers;
    setLayerInfo(infoOf(next.layers));
    const has = (id: string) => next.layers.some((l) => l.id === id);
    setActive((a) => (has(a) ? a : next.active));
    setPickedLayers((p) => {
      const still = p.filter(has);
      return still.length ? still : [next.active];
    });
    const size = { width: image.pixels.width, height: image.pixels.height };
    setCanvasSize(size);
    view.resize(size);
    setSelection(null);
    draw();
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [image, imageId]);
  useEffect(() => view.resize({ width, height }), [view, width, height]);

  const rgba = (color: string): Rgba => {
    const parsed = parseCssColor(color);
    return parsed ? rgbaOf(parsed) : [0, 0, 0, 255];
  };

  const save = () => {
    window.clearTimeout(soon.current);
    if (soon.current) pending.current--;
    soon.current = 0;
    const all = layers.current;
    const flat = copyPixels(visiblePixels());
    const plain = all.length === 1 && all[0]!.visible && all[0]!.name === "Layer 1";
    const stack = plain
      ? undefined
      : {
          active,
          layers: all.map((l) => ({ ...l, pixels: copyPixels(l.pixels) })),
        };
    pending.current++;
    saving.current = saving.current.then(async () => {
      try {
        const blob = await pngBlob(flat, stack);
        if (blob.size > MAX_IMAGE_SIZE) {
          setProblem(`Image is too large as a PNG (${formatSize(blob.size)}/5 MB).`);
          return;
        }
        setProblem("");
        const before = current.current;
        const { workspace } = store.state;
        const id = newId();
        await putAssetBytes(workspace, id, blob);
        if (store.state.workspace !== workspace) return;
        const name =
          before.type === "image/png" ? before.name : before.name.replace(/\.\w+$/, "") + ".png";
        shownId.current = id;
        store.replaceImage(before.id, { id, name, type: "image/png", size: blob.size });
        current.current = { ...before, id, name, type: "image/png", size: blob.size };
        showImage(id);
      } finally {
        pending.current--;
      }
    });
  };
  // A burst, like holding an arrow key, is one save and one step to undo.
  const latestSave = useRef(save);
  useEffect(() => {
    latestSave.current = save;
  });
  const saveSoon = () => {
    window.clearTimeout(soon.current);
    if (!soon.current) pending.current++;
    soon.current = window.setTimeout(() => latestSave.current(), 400);
  };
  useEffect(() => () => void (soon.current && latestSave.current()), []);

  const cellAt = (at: { x: number; y: number }): Cell => {
    const p = view.toCanvas(at.x, at.y);
    return { x: Math.floor(p.x), y: Math.floor(p.y) };
  };

  const pickColorAt = (cell: Cell) => {
    const picked = pixelAt(visiblePixels(), cell.x, cell.y);
    if (picked[3] === 0) return;
    const to = isPaint(tool) && tool !== "eraser" ? tool : spriteSession.lastPaint;
    setStyle({ color: hexOf(picked) }, to);
    setTool(to);
  };

  const paintStroke = (e: React.PointerEvent<HTMLElement>, from: Cell) => {
    const t = tool as "brush" | "eraser";
    const layer = layerNow();
    const base = copyPixels(layer.pixels);
    const { size, color } = styles[t];
    const begin = () => new Stroke(layer.pixels, base, rgba(color), t === "eraser");
    const around = (a: Cell, b: Cell): Box => ({
      x: Math.min(a.x, b.x) - size,
      y: Math.min(a.y, b.y) - size,
      w: Math.abs(a.x - b.x) + size * 2 + 1,
      h: Math.abs(a.y - b.y) + size * 2 + 1,
    });
    let stroke = begin();
    let last = from;
    let touched = around(from, from);
    stroke.dab(from.x, from.y, size);
    draw(touched);
    drags.follow(e, {
      now: true,
      onMove: ({ x, y, shift, event }) => {
        if (shift) {
          const cell = cellAt({ x, y });
          const end = angleEnd(from.x, from.y, cell.x, cell.y);
          setPixels(layer, copyPixels(base));
          stroke = begin();
          stroke.line(from.x, from.y, end.x, end.y, size);
          const part = around(from, end);
          draw(union([touched, part])!);
          touched = part;
          last = end;
          return;
        }
        // Every place the pointer was, not only where it is this frame.
        const passed = event.getCoalescedEvents?.() ?? [];
        const points = passed.length ? passed.map((p) => ({ x: p.clientX, y: p.clientY })) : [];
        let part: Box | null = null;
        for (const point of [...points, { x, y }]) {
          const cell = cellAt(point);
          if (cell.x === last.x && cell.y === last.y) continue;
          stroke.line(last.x, last.y, cell.x, cell.y, size);
          part = union([...(part ? [part] : []), around(last, cell)]);
          last = cell;
        }
        if (!part) return;
        touched = union([touched, part])!;
        draw(part);
      },
      onEnd: ({ canceled }) => {
        if (canceled) {
          setPixels(layer, base);
          return draw();
        }
        if (t === "brush") usedColor(hexOf(rgba(color)));
        save();
      },
    });
  };

  const paintShape = (e: React.PointerEvent<HTMLElement>, from: Cell) => {
    const t = tool as "line" | "rectangle" | "ellipse";
    const layer = layerNow();
    const base = copyPixels(layer.pixels);
    const { size, color, filled } = styles[t];
    let touched: Box | null = null;
    const show = (to: Cell, shift: boolean) => {
      const end = !shift ? to : (t === "line" ? angleEnd : squareEnd)(from.x, from.y, to.x, to.y);
      setPixels(layer, copyPixels(base));
      const stroke = new Stroke(layer.pixels, base, rgba(color));
      const box = boxOf(from.x, from.y, end.x, end.y);
      if (t === "line") stroke.line(from.x, from.y, end.x, end.y, size);
      else if (t === "rectangle") rectangle(stroke, box, filled, size);
      else ellipse(stroke, box, filled, size);
      const part = { x: box.x - size, y: box.y - size, w: box.w + size * 2, h: box.h + size * 2 };
      draw(touched ? union([touched, part])! : part);
      touched = part;
    };
    show(from, false);
    drags.follow(e, {
      now: true,
      onMove: ({ x, y, shift }) => show(cellAt({ x, y }), shift),
      onEnd: ({ canceled }) => {
        if (canceled) {
          setPixels(layer, base);
          return draw();
        }
        usedColor(hexOf(rgba(color)));
        save();
      },
    });
  };

  const fillAt = ({ x, y }: Cell) => {
    const layer = layerNow();
    const st = styles.fill;
    const sample = st.sampleAll ? visiblePixels() : layer.pixels;
    const changed = smartFill(
      layer.pixels,
      x,
      y,
      rgba(st.color),
      {
        tolerance: Math.round((st.tolerance / 100) * 255),
        contiguous: st.contiguous,
        antialias: st.antialias,
      },
      sample === layer.pixels ? undefined : sample,
    );
    if (!changed) return;
    usedColor(hexOf(rgba(st.color)));
    draw();
    save();
  };

  /** Takes the selected pixels off their layers, or uses the ones already taken. */
  const lift = (box: Box): Lifted =>
    (lifted.current ??= {
      pieces: layers.current
        .filter((l) => l.id === active || pickedLayers.includes(l.id))
        .map((layer) => {
          const piece = {
            layer,
            base: copyPixels(layer.pixels),
            pixels: extract(layer.pixels, box),
          };
          clearBox(piece.base, box);
          return piece;
        }),
    });
  const place = ({ pieces }: Lifted, box: Box, mirror?: { across: boolean; down: boolean }) => {
    for (const { layer, base, pixels } of pieces) {
      setPixels(layer, copyPixels(base));
      const same =
        pixels.width === box.w && pixels.height === box.h && !mirror?.across && !mirror?.down;
      paste(
        layer.pixels,
        same ? pixels : scaledPixels(pixels, Math.max(1, box.w), Math.max(1, box.h), mirror),
        box.x,
        box.y,
      );
    }
    draw();
  };

  // What a drag of the selection does to the pixels in it; Escape puts them back.
  const carrying = (from: Box, copy: boolean) => {
    const before = layers.current.map((l) => ({ layer: l, pixels: l.pixels }));
    const wasLifted = lifted.current;
    if (copy) lifted.current = null;
    const held = lift(from);
    // With Alt it moves a copy, and leaves what it came from.
    if (copy) for (const piece of held.pieces) piece.base = copyPixels(piece.layer.pixels);
    let last: { box: Box; mirror?: Resized["mirror"] } | undefined;
    return {
      show: (box: Box, mirror?: Resized["mirror"]) => {
        if (
          last &&
          sameBox(box, last.box) &&
          mirror?.across === last.mirror?.across &&
          mirror?.down === last.mirror?.down
        )
          return;
        last = { box, mirror };
        place(held, box, mirror);
        draft.set({ selection: box });
      },
      onEnd: ({ canceled, moved }: DragEnd) => {
        draft.set(null);
        if (canceled || !moved || !last) {
          lifted.current = wasLifted;
          if (last) for (const { layer, pixels } of before) setPixels(layer, pixels);
          return draw();
        }
        if (last.mirror?.across || last.mirror?.down) lifted.current = null;
        setSelectionState(last.box);
        save();
      },
    };
  };

  const pressSelect = (e: React.PointerEvent<HTMLElement>, from: Cell) => {
    const toCanvas = (x: number, y: number) => cellAt({ x, y });
    if (selection && inside(selection, from)) {
      const start = selection;
      const { show, onEnd } = carrying(start, e.altKey);
      return drags.move(e, {
        toCanvas,
        onStep: ({ dx, dy }) => show({ ...start, x: start.x + dx, y: start.y + dy }),
        onMove: () => {},
        onEnd,
        say: (dx, dy) => `Moved to ${start.x + dx}, ${start.y + dy}`,
      });
    }
    setSelection(null);
    drags.draw(e, from, {
      toCanvas,
      // Both the first and the last pixel are in it.
      fit: (box) => ({ ...box, w: box.w + 1, h: box.h + 1 }),
      onStep: ({ box }) => draft.set({ selection: clipBox(box, width, height) }),
      onResize: ({ box }) => setSelection(clipBox(box, width, height)),
      onEnd: () => draft.set(null),
      say: (box) => `Selected ${box.w} by ${box.h}`,
    });
  };

  const resizing = {
    toCanvas: view.toCanvas,
    fit: wholeBox,
    say: (box: Box) => `${box.w} by ${box.h}`,
  };
  const resizeSelection = (e: React.PointerEvent<HTMLElement>) => {
    const { show, onEnd } = carrying(selection!, e.altKey);
    return {
      ...resizing,
      box: selection!,
      onStep: ({ box, mirror }: Resized) => show(box, mirror),
      onResize: () => {},
      onEnd,
    };
  };
  const changeSelection = (box: Box) => {
    place(lift(selection!), box);
    setSelectionState(box);
    saveSoon();
  };

  const onPress = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("input")) return;
    const cell = cellAt({ x: e.clientX, y: e.clientY });
    if (tool === "picker" || (e.altKey && isPaint(tool) && tool !== "text"))
      return pickColorAt(cell);
    if (tool === "select") return pressSelect(e, cell);
    if (!isPaint(tool)) return;
    if (!layerNow().visible) return setProblem("The layer is hidden. Show it to paint on it.");
    lifted.current = null;
    if (tool === "text") setTyping({ ...cell, text: "" });
    else if (tool === "fill") fillAt(cell);
    else if (tool === "brush" || tool === "eraser") paintStroke(e, cell);
    else paintShape(e, cell);
  };

  const edit = (change: (pixels: Pixels) => Pixels | void) => {
    const layer = layerNow();
    const next = change(layer.pixels);
    if (next) setPixels(layer, next);
    draw();
    save();
  };

  const commitText = () => {
    const t = typing;
    setTyping(null);
    if (!t || !t.text.trim()) return;
    const st = styles.text;
    const piece = textPixels(width, height, t.x, t.y, t.text, {
      font: st.font,
      size: st.fontSize,
      bold: st.bold,
      italic: st.italic,
      color: rgba(st.color),
      sharp: st.sharp,
    });
    usedColor(hexOf(rgba(st.color)));
    edit((pixels) => paste(pixels, piece, 0, 0));
  };

  const removeSelection = () => {
    if (!selection) return;
    lifted.current = null;
    edit((pixels) => clearBox(pixels, selection));
  };
  const copySelection = () => {
    if (!selection) return;
    remember("pixels", extract(layerNow().pixels, selection));
    remember("pixelsAt", { x: selection.x, y: selection.y });
  };
  const pasteClipboard = () => {
    const piece = spriteSession.pixels;
    if (!piece) return;
    // Back where it was copied, or as near as this picture has.
    const at = {
      x: Math.max(0, Math.min(width - piece.width, spriteSession.pixelsAt.x)),
      y: Math.max(0, Math.min(height - piece.height, spriteSession.pixelsAt.y)),
    };
    const layer = layerNow();
    const base = copyPixels(layer.pixels);
    const box = { ...at, w: piece.width, h: piece.height };
    setSelection(box);
    lifted.current = { pieces: [{ layer, base, pixels: copyPixels(piece) }] };
    place(lifted.current, box);
    setTool("select");
    save();
  };
  // Each change of the selected pixels, or of every layer when nothing is selected.
  const transform = (change: (pixels: Pixels) => Pixels) => {
    if (!selection) {
      for (const layer of layers.current) setPixels(layer, change(layer.pixels));
      const { width, height } = layers.current[0]!.pixels;
      setCanvasSize({ width, height });
      draw();
      return save();
    }
    const held = lift(selection);
    const { x, y, w, h } = selection;
    const now = held.pieces.map((p) =>
      p.pixels.width === w && p.pixels.height === h ? p.pixels : scaledPixels(p.pixels, w, h),
    );
    held.pieces.forEach((piece, i) => (piece.pixels = change(now[i]!)));
    const { width: nw, height: nh } = held.pieces[0]!.pixels;
    const box = { x: x + Math.floor((w - nw) / 2), y: y + Math.floor((h - nh) / 2), w: nw, h: nh };
    place(held, box);
    setSelectionState(box);
    save();
  };
  const flip = (across: boolean) => transform((pixels) => flipped(pixels, across));
  const rotate = () => transform(rotated);

  const layersChanged = (next: Layer[], nextActive = active) => {
    lifted.current = null;
    layers.current = next;
    setLayerInfo(infoOf(next));
    setActive(nextActive);
    if (nextActive !== active) setPickedLayers([nextActive]);
    draw();
    save();
  };
  const addLayer = () => {
    const all = layers.current;
    const at = all.findIndex((l) => l.id === active) + 1;
    const used = new Set(all.map((l) => l.name));
    let n = all.length + 1;
    while (used.has(`Layer ${n}`)) n++;
    const layer = {
      id: newId(),
      name: `Layer ${n}`,
      visible: true,
      pixels: makePixels(width, height),
    };
    layersChanged([...all.slice(0, at), layer, ...all.slice(at)], layer.id);
  };
  const deleteLayer = () => {
    const all = layers.current;
    if (all.length < 2) return;
    const at = all.findIndex((l) => l.id === active);
    const rest = all.filter((l) => l.id !== active);
    layersChanged(rest, rest[Math.max(0, at - 1)]!.id);
    setSelection(null);
  };
  const isMoving = (l: Layer) => l.id === active || pickedLayers.includes(l.id);
  const stepLayers = (by: 1 | -1) => {
    const all = [...layers.current];
    const order = by > 0 ? [...all.keys()].reverse() : [...all.keys()];
    for (const i of order) {
      const j = i + by;
      if (!isMoving(all[i]!) || j < 0 || j >= all.length || isMoving(all[j]!)) continue;
      [all[i], all[j]] = [all[j]!, all[i]!];
    }
    layersChanged(all);
  };
  const layersToEnd = (top: boolean) => {
    const mine = layers.current.filter(isMoving);
    const rest = layers.current.filter((l) => !isMoving(l));
    layersChanged(top ? [...rest, ...mine] : [...mine, ...rest]);
  };
  const arrange: Arrange | undefined =
    layerInfo.length > 1
      ? {
          forward: () => stepLayers(1),
          backward: () => stepLayers(-1),
          front: () => layersToEnd(true),
          back: () => layersToEnd(false),
        }
      : undefined;

  /** Crops or grows the picture to a box in its own pixels. */
  const resizeCanvas = (box: Box) => {
    const w = Math.max(1, Math.min(MAX_SHEET_SIDE, box.w));
    const h = Math.max(1, Math.min(MAX_SHEET_SIDE, box.h));
    if (!box.x && !box.y && w === width && h === height) return;
    for (const layer of layers.current) {
      const next = makePixels(w, h);
      paste(next, layer.pixels, -box.x, -box.y);
      setPixels(layer, next);
    }
    setCanvasSize({ width: w, height: h });
    setSelection(null);
    draw();
    save();
  };
  const sizing = {
    ...resizing,
    box: { x: 0, y: 0, w: width, h: height },
    keepSides: true,
    onStep: ({ box }: Resized) => draft.set({ canvas: box }),
    onResize: ({ box }: Resized) => resizeCanvas(box),
    onEnd: () => draft.set(null),
  };

  const rows = [...layerInfo].reverse().map((l) => ({
    id: l.id,
    name: l.name,
    hidden: !l.visible,
    icon: <RiImageLine />,
  }));

  const pickTool = (t: Tool) => {
    if (isPaint(t) && t !== "eraser") remember("lastPaint", t);
    if (t !== "select") setSelection(null);
    setTool(t);
  };

  const actions: SpriteActions = {
    flip,
    rotate,
    fit: view.fit,
    selectAll: () => {
      pickTool("select");
      setSelection({ x: 0, y: 0, w: width, h: height });
    },
    hasPicked: () => !!selection,
    copy: copySelection,
    cut: () => {
      copySelection();
      removeSelection();
    },
    paste: pasteClipboard,
    canPaste: () => !!spriteSession.pixels,
    remove: removeSelection,
    resizeCanvas: () => pickTool("canvas"),
    crop: () => setCropping(canvas.current!.toDataURL()),
  };
  useEffect(() => {
    activeSprite.set(actions);
  });
  useEffect(() => () => activeSprite.set(null), []);

  const onKey = (e: KeyboardEvent) => {
    // Escape cancels the drag, and a tool changed in the middle of a stroke would end it oddly.
    if (drags.isDragging()) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toUpperCase();
    const by = e.shiftKey ? 10 : 1;
    const nudge = (dx: number, dy: number) => {
      const to = { ...selection!, x: selection!.x + dx * by, y: selection!.y + dy * by };
      stepMove(dx, dy, {
        onMove: () => changeSelection(to),
        say: () => `Moved to ${to.x}, ${to.y}`,
      });
    };
    if (mod && key === "C" && selection) copySelection();
    else if (mod && key === "X" && selection) actions.cut();
    else if (mod && key === "V" && spriteSession.pixels) pasteClipboard();
    else if (mod && key === "A") actions.selectAll();
    else if (mod || e.altKey) return;
    else if (e.shiftKey && e.code === "Digit1") view.fit();
    else if ((e.key === "Delete" || e.key === "Backspace") && selection) removeSelection();
    else if (e.key === "Escape" && selection) setSelection(null);
    else if (e.key === "ArrowLeft" && selection) nudge(-1, 0);
    else if (e.key === "ArrowRight" && selection) nudge(1, 0);
    else if (e.key === "ArrowUp" && selection) nudge(0, -1);
    else if (e.key === "ArrowDown" && selection) nudge(0, 1);
    else if (e.key === "[" && style) setStyle({ size: Math.max(1, style.size - 1) });
    else if (e.key === "]" && style) setStyle({ size: Math.min(64, style.size + 1) });
    else {
      const match = TOOLS.find((t) => t.key === key);
      if (!match) return;
      pickTool(match.tool);
    }
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <>
      <SpriteLayout
        asset={asset}
        tools={TOOLS}
        tool={tool}
        onTool={pickTool}
        onKey={onKey}
        problem={problem}
        options={
          tool === "canvas" ? (
            <CanvasSize
              width={width}
              height={height}
              max={MAX_SHEET_SIDE}
              onChange={(w, h) => resizeCanvas({ x: 0, y: 0, w, h })}
            />
          ) : (
            isPaint(tool) && <BitmapOptions tool={tool} style={styles[tool]} setStyle={setStyle} />
          )
        }
        actions={
          <>
            {typing && <TypingKeys onCancel={() => setTyping(null)} />}
            {selection && (
              <>
                <Hint label="Copy">
                  <ToolbarButton
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Copy"
                    onClick={copySelection}
                  >
                    <RiFileCopyLine />
                  </ToolbarButton>
                </Hint>
                <Hint label="Delete">
                  <ToolbarButton
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Delete"
                    onClick={removeSelection}
                  >
                    <RiDeleteBinLine />
                  </ToolbarButton>
                </Hint>
              </>
            )}
            <Hint label={selection ? "Flip Selection Horizontal" : "Flip Horizontal"}>
              <ToolbarButton
                size="icon-sm"
                variant="ghost"
                aria-label="Flip Horizontal"
                onClick={() => flip(true)}
              >
                <RiFlipHorizontalLine />
              </ToolbarButton>
            </Hint>
            <Hint label={selection ? "Flip Selection Vertical" : "Flip Vertical"}>
              <ToolbarButton
                size="icon-sm"
                variant="ghost"
                aria-label="Flip Vertical"
                onClick={() => flip(false)}
              >
                <RiFlipVerticalLine />
              </ToolbarButton>
            </Hint>
            <Hint label="Crop...">
              <ToolbarButton
                size="icon-sm"
                variant="ghost"
                aria-label="Crop"
                onClick={actions.crop}
              >
                <RiCropLine />
              </ToolbarButton>
            </Hint>
            <Hint label={selection ? "Rotate Selection" : "Rotate"}>
              <ToolbarButton size="icon-sm" variant="ghost" aria-label="Rotate" onClick={rotate}>
                <RiClockwise2Line />
              </ToolbarButton>
            </Hint>
          </>
        }
        controls={
          <>
            <Place hover={hover} width={width} height={height} />
            <span className="text-muted-fg">
              <IconLabel label="Grid" icon={<RiGridLine />} />
            </span>
            <div className="mx-1 w-18 shrink-0">
              <ValueInput
                aria-label="Grid"
                value={GRIDS.find((g) => g.size === grid)?.label ?? "Off"}
                options={GRIDS.map((g) => g.label)}
                onCommit={(label) => {
                  const found = GRIDS.find((g) => g.label === label);
                  if (!found) return;
                  remember("grid", found.size);
                  setGrid(found.size);
                }}
                inputClassName="font-sans"
              />
            </div>
            <ZoomButtons view={view} />
            <CheckerToggle />
          </>
        }
        side={
          <>
            <Swatches
              colors={colors}
              color={style?.color}
              onPick={(color) => {
                const to = isPaint(tool) && tool !== "eraser" ? tool : spriteSession.lastPaint;
                setStyle({ color }, to);
                pickTool(to);
              }}
            />
            <LayersPanel
              rows={rows}
              selected={tool === "canvas" ? [] : pickedLayers}
              onSelect={(id, how) => {
                if (tool === "canvas") setTool("select");
                lifted.current = null;
                if (how === "toggle") {
                  const has = pickedLayers.includes(id);
                  const next = has ? pickedLayers.filter((p) => p !== id) : [...pickedLayers, id];
                  if (!next.length) return;
                  setPickedLayers(next);
                  setActive(has ? next.at(-1)! : id);
                } else if (how === "range") {
                  const ids = rows.map((r) => r.id);
                  const from = ids.indexOf(active);
                  const to = ids.indexOf(id);
                  setPickedLayers(ids.slice(Math.min(from, to), Math.max(from, to) + 1));
                  setActive(id);
                } else {
                  setPickedLayers([id]);
                  setActive(id);
                }
              }}
              onMove={(ids, to) => {
                const order = rows.map((r) => r.id);
                const index = to
                  ? order.indexOf(to.id) + (to.where === "after" ? 1 : 0)
                  : order.length;
                const before = order.slice(0, index).filter((id) => !ids.includes(id));
                const after = order.slice(index).filter((id) => !ids.includes(id));
                const next = [...before, ...ids, ...after].reverse();
                const byId = new Map(layers.current.map((l) => [l.id, l]));
                layersChanged(next.map((id) => byId.get(id)!));
              }}
              onToggleHidden={(id) =>
                layersChanged(
                  layers.current.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)),
                )
              }
              onRename={(id, name) =>
                name.trim() &&
                layersChanged(
                  layers.current.map((l) =>
                    l.id === id ? { ...l, name: name.trim().slice(0, 100) } : l,
                  ),
                )
              }
              arrange={arrange}
              background={{ picked: tool === "canvas", onPick: () => pickTool("canvas") }}
              actions={
                <>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label="Add Layer"
                    tooltip="Add Layer"
                    onClick={addLayer}
                  >
                    <RiAddLine />
                  </Button>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label="Delete Layer"
                    tooltip="Delete Layer"
                    disabledWhy={layerInfo.length < 2 ? "A picture needs one layer." : undefined}
                    onClick={deleteLayer}
                  >
                    <RiDeleteBinLine />
                  </Button>
                </>
              }
            />
          </>
        }
      >
        <CanvasFrame
          view={view}
          hand={tool === "hand"}
          onCancel={drags.cancel}
          className={tool === "select" || tool === "canvas" ? "cursor-default" : "cursor-crosshair"}
          onPointerDown={onPress}
          onPointerMove={(e) => {
            const cell = cellAt({ x: e.clientX, y: e.clientY });
            const now = hover.get();
            if (now?.x !== cell.x || now?.y !== cell.y) hover.set(cell);
          }}
          onPointerLeave={() => hover.set(null)}
        >
          <Picture width={width} height={height}>
            <OnionSkin asset={asset} />
            <canvas
              ref={(el) => {
                canvas.current = el;
                if (el && el.width !== width) draw();
              }}
              role="img"
              aria-label={asset.name}
              className="absolute inset-0 size-full"
              style={{ imageRendering: "pixelated" }}
            />
          </Picture>
          {grid > 0 && <GridLines view={view} width={width} height={height} step={grid} />}
          <SelectionBox draft={draft} selection={selection}>
            {tool === "select" && selection && !typing && (
              <BoxHandles
                view={view}
                box={selection}
                onPress={(handle, e) => drags.resize(e, handle, resizeSelection(e))}
                onKey={(handle, e) =>
                  resizeKey(e, handle, {
                    ...resizing,
                    box: selection,
                    onResize: ({ box }) => changeSelection(box),
                  })
                }
              />
            )}
          </SelectionBox>
          {tool === "canvas" && (
            <LiveEdge draft={draft} width={width} height={height}>
              <BoxHandles
                view={view}
                box={sizing.box}
                onPress={(handle, e) => drags.resize(e, handle, sizing)}
                onKey={(handle, e) => resizeKey(e, handle, sizing)}
              />
            </LiveEdge>
          )}
          {typing && (
            <CanvasText
              x={typing.x}
              y={typing.y}
              width={textBox({ ...typing, ...styles.text, size: styles.text.fontSize }).w}
              value={typing.text}
              onChange={(text) => setTyping({ ...typing, text })}
              onConfirm={commitText}
              onCancel={() => setTyping(null)}
              style={{
                fontFamily: styles.text.font,
                fontStyle: styles.text.italic ? "italic" : undefined,
                fontWeight: styles.text.bold ? "bold" : undefined,
                fontSize: px(styles.text.fontSize),
                lineHeight: 1,
                color: styles.text.color,
              }}
            />
          )}
          {(tool === "brush" || tool === "eraser") && (
            <BrushCursor hover={hover} size={styles[tool].size} />
          )}
        </CanvasFrame>
      </SpriteLayout>
      {cropping && (
        <CropDialog
          src={cropping}
          start={selection}
          pixelated
          onCrop={resizeCanvas}
          onClose={() => setCropping(null)}
        />
      )}
    </>
  );
}

function SelectionBox({
  draft,
  selection,
  children,
}: {
  draft: { useValue: () => Draft | null };
  selection: Box | null;
  /** Its handles, which wait for a drag to end. */
  children: React.ReactNode;
}) {
  const live = draft.useValue();
  const box = live?.selection ?? (live?.selection === undefined ? selection : null);
  return (
    <>
      {box && (
        <BoxAt
          box={box}
          className="pointer-events-none absolute border border-dashed border-info outline-1 -outline-offset-1 outline-white/40"
        >
          {live?.selection && (
            <DragLabel>
              {box.w}×{box.h}
            </DragLabel>
          )}
        </BoxAt>
      )}
      <div className={cn(live?.selection !== undefined && "opacity-0")}>{children}</div>
    </>
  );
}

function LiveEdge({
  draft,
  ...props
}: { draft: { useValue: () => Draft | null } } & Omit<
  React.ComponentProps<typeof CanvasEdge>,
  "live"
>) {
  return <CanvasEdge live={draft.useValue()?.canvas} {...props} />;
}

function BrushCursor({ hover, size }: { hover: { useValue: () => Cell | null }; size: number }) {
  const at = hover.useValue();
  if (!at) return null;
  const back = Math.floor((size - 1) / 2);
  return (
    <BoxAt
      box={{ x: at.x - back, y: at.y - back, w: size, h: size }}
      className={cn(
        "pointer-events-none absolute border border-white mix-blend-difference",
        size > 2 && "rounded-full",
      )}
    />
  );
}

function Place({
  hover,
  width,
  height,
}: {
  hover: { useValue: () => Cell | null };
  width: number;
  height: number;
}) {
  const at = hover.useValue();
  const on = at && at.x >= 0 && at.y >= 0 && at.x < width && at.y < height;
  return (
    <span className="min-w-14 shrink-0 px-1 text-center text-muted-fg tabular-nums">
      {on ? `${at.x}, ${at.y}` : `${width}×${height}`}
    </span>
  );
}

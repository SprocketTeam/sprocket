import {
  RiArtboardLine,
  RiBringForward,
  RiBringToFront,
  RiCheckboxBlankCircleLine,
  RiCheckboxBlankLine,
  RiCursorLine,
  RiDeleteBinLine,
  RiFileCopyLine,
  RiFlipHorizontalLine,
  RiFlipVerticalLine,
  RiFolderLine,
  RiFolderOpenLine,
  RiGridLine,
  RiGroupLine,
  RiHand,
  RiImageLine,
  RiPenNibLine,
  RiSendBackward,
  RiSendToBack,
  RiShapeLine,
  RiSubtractLine,
  RiText,
  RiCropLine,
} from "@remixicon/react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Toggle } from "@sprocket/ui/chrome/toggle";
import { createRequest } from "../../../extensions/requests.ts";
import { newId } from "../../../id";
import type { Asset } from "../../../project/model.ts";
import { angleEnd } from "../../../project/paint.ts";
import {
  boundsOf,
  groupName,
  hasFill,
  isClosed,
  MAX_SIDE,
  moved,
  resized,
  shapeName,
  snapValue,
  type Shape,
  type ShapeKind,
  type VectorDoc,
  writeSvg,
} from "../../../project/vector.ts";
import {
  arranged,
  grouped,
  groupPath,
  hiddenShapes,
  movedTo,
  pasted,
  pickedNodes,
  pieceOf,
  shapesIn,
  sharedParent,
  treeOf,
  ungrouped,
  unitAt,
  type Grouped,
  type VectorNode,
} from "../../../project/vectorGroups.ts";
import { useAltHeld } from "../../../ui/altHeld.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { SnapToggle } from "../../../ui/SnapToggle.tsx";
import { BoxHandles } from "@sprocket/ui/chrome/box-handles";
import { ZoomButtons } from "@sprocket/ui/chrome/canvas-frame";
import { ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import { useCanvasDrags } from "@sprocket/ui/hooks/use-canvas-drags";
import { useCanvasView } from "@sprocket/ui/hooks/use-canvas-view";
import {
  guidesOf,
  lineUp,
  union,
  wholeBox,
  type Box,
  type Handle,
} from "@sprocket/ui/lib/canvas-box";
import type { DragEnd } from "@sprocket/ui/lib/canvas-host";
import { stepMove } from "@sprocket/ui/lib/canvas-move";
import { resizeKey, type Resized } from "@sprocket/ui/lib/canvas-resize";
import { CanvasFrame } from "../CanvasFrame.tsx";
import { CanvasSize } from "./CanvasSize.tsx";
import { TypingKeys } from "./CanvasText.tsx";
import { CheckerToggle } from "./CheckerToggle.tsx";
import { CropDialog } from "./CropDialog.tsx";
import { LayersPanel, type Arrange, type LayerRow } from "./LayersPanel.tsx";
import { SpriteLayout, type ToolInfo } from "./SpriteLayout.tsx";
import { activeSprite, type SpriteActions } from "./spriteSession.ts";
import { GridLines } from "./Stage.tsx";
import { Swatches } from "./Swatches.tsx";
import {
  remember,
  setVectorStyle,
  spriteSession,
  vectorStyles,
  type VectorStyle,
  type VectorTool,
} from "./toolStyles.ts";
import { mirrored, shapeAt, type VectorDraft as Draft } from "./vectorDraft.ts";
import { VectorOptions } from "./VectorOptions.tsx";
import { LiveEdge, PickedHandles, TextEditor, VectorStage } from "./VectorStage.tsx";
import { normalColor, restyled, shapeColors, styleOf } from "./vectorStyle.ts";

type Tool = "select" | "hand" | "canvas" | VectorTool;

const isDrawing = (t: Tool): t is VectorTool => t !== "select" && t !== "hand" && t !== "canvas";

/** How near, in screen pixels, a drag lines up with another shape. */
const REACH = 5;

const TOOLS: ToolInfo<Tool>[] = [
  { tool: "select", label: "Select", key: "V", icon: <RiCursorLine /> },
  { tool: "hand", label: "Pan", key: "H", icon: <RiHand /> },
  { tool: "rect", label: "Rectangle", key: "R", icon: <RiCheckboxBlankLine /> },
  { tool: "ellipse", label: "Ellipse", key: "O", icon: <RiCheckboxBlankCircleLine /> },
  { tool: "line", label: "Line", key: "L", icon: <RiSubtractLine className="-rotate-45" /> },
  { tool: "pen", label: "Pen", key: "B", icon: <RiPenNibLine /> },
  { tool: "text", label: "Text", key: "T", icon: <RiText /> },
  { tool: "canvas", label: "Canvas Size", key: "C", icon: <RiArtboardLine /> },
];

// The shapes each drawing tool makes, so its inputs also change those shapes when picked.
const TOOL_KIND: Record<VectorTool, ShapeKind> = {
  rect: "rect",
  ellipse: "ellipse",
  line: "line",
  pen: "path",
  text: "text",
};

const KIND_ICONS: Record<ShapeKind, ReactNode> = {
  rect: <RiCheckboxBlankLine />,
  ellipse: <RiCheckboxBlankCircleLine />,
  line: <RiSubtractLine className="-rotate-45" />,
  path: <RiPenNibLine />,
  curve: <RiShapeLine />,
  text: <RiText />,
  image: <RiImageLine />,
};

const SNAPS = [
  { label: "1 px", size: 1 },
  { label: "2 px", size: 2 },
  { label: "4 px", size: 4 },
  { label: "8 px", size: 8 },
  { label: "16 px", size: 16 },
];
const tidy = (n: number) => Math.round(n * 10) / 10;
const countOf = (ids: readonly string[]) =>
  `${ids.length} ${ids.length === 1 ? "shape" : "shapes"}`;

/** Draws and changes a picture's shapes. */
export function VectorEditor({
  asset,
  doc,
  docNow,
  problem,
  onChange,
}: {
  asset: Asset;
  doc: VectorDoc;
  /** The shapes as they are now, ahead of the next render. */
  docNow: RefObject<VectorDoc | null>;
  problem: string;
  /** Without `commit` the change shows but isn't saved. */
  onChange: (doc: VectorDoc, commit?: boolean) => void;
}) {
  const [draft] = useState(() => createRequest<Draft | null>(null));
  const [tool, setTool] = useState<Tool>("select");
  const [pickedIds, setPicked] = useState<string[]>([]);
  // The group opened by a double-click, whose shapes are picked one by one.
  const [entered, setEntered] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<string[]>([]);
  const [styles, setStyles] = useState(() => ({ ...vectorStyles }));
  const [snapOn, setSnapOnState] = useState(spriteSession.snapOn);
  const [snapSize, setSnapSizeState] = useState(spriteSession.snapSize);
  const snap = snapOn ? snapSize : 0;
  const setSnapOn = (on: boolean) => {
    remember("snapOn", on);
    setSnapOnState(on);
  };
  const [showGrid, setShowGridState] = useState(spriteSession.showGrid);
  const alt = useAltHeld();
  const view = useCanvasView(doc, { max: 64, pixels: false });
  useEffect(
    () => view.resize({ width: doc.width, height: doc.height }),
    [view, doc.width, doc.height],
  );
  const drags = useCanvasDrags();
  /** The picture as it was when Crop opened. */
  const [cropping, setCropping] = useState<string | null>(null);
  // Where Shift-click in the layers list measures from.
  const lastRow = useRef<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  const shapes = doc.shapes;
  const picked = pickedIds.filter((id) => shapes.some((s) => s.id === id));
  const pickedShapes = shapes.filter((s) => picked.includes(s.id));
  const tree = treeOf(doc);
  const hiddenIds = hiddenShapes(doc);
  const units = pickedNodes(tree, picked);
  const pickedGroups = units.flatMap((u) => ("group" in u ? [u.group.id] : []));
  const pickedBox = union(pickedShapes.filter((s) => !hiddenIds.has(s.id)).map(boundsOf));
  // One turned shape gets its handles turned with it; several share a straight box.
  const turned = pickedShapes.length === 1 ? pickedShapes[0]!.rotation : 0;
  const one = pickedShapes.length === 1 ? pickedShapes[0]! : undefined;

  const setShapes = (next: Shape[], commit = true) =>
    onChange({ ...docNow.current!, shapes: next }, commit);
  const updateWhere = (test: (s: Shape) => boolean, patch: (s: Shape) => Shape, commit = true) =>
    setShapes(
      docNow.current!.shapes.map((s) => (test(s) ? patch(s) : s)),
      commit,
    );
  const updatePicked = (patch: (s: Shape) => Shape, commit = true) =>
    updateWhere((s) => picked.includes(s.id), patch, commit);

  const enter = (id: string | null) => {
    setEntered(id);
    if (id) setOpenGroups((open) => [...new Set([...open, ...groupPath(doc, id), id])]);
  };
  const pickNone = () => {
    setPicked([]);
    setEntered(null);
  };

  const paint = (t: VectorTool) => {
    const st = styles[t];
    return {
      fill: normalColor(st.fill),
      ...(st.gradient && { gradient: st.gradient }),
      stroke: normalColor(st.stroke),
      strokeWidth: st.strokeWidth,
      ...(st.strokeAlign !== "center" && { strokeAlign: st.strokeAlign }),
      rotation: 0,
      opacity: 1,
    };
  };

  const label = (box: Box) => `${tidy(box.w)}×${tidy(box.h)}`;
  // What a drag can line up with: every other shape that shows, and the picture itself.
  const guidesFor = (moving: ReadonlySet<string>) =>
    guidesOf([
      { x: 0, y: 0, w: doc.width, h: doc.height },
      ...docNow
        .current!.shapes.filter((s) => !moving.has(s.id) && !hiddenIds.has(s.id))
        .map(boundsOf),
    ]);

  /** Shows a drag's shapes, and saves them if it drops. */
  const showShapes = (next: Draft) => draft.set(next);
  const saveShapes = (onEnd?: (moved: boolean) => void) => (end: DragEnd) => {
    const next = draft.get()?.shapes;
    if (!end.canceled && next) setShapes(next);
    draft.set(null);
    onEnd?.(!end.canceled && end.moved);
  };
  const withShapes = (changed: Shape[]) => {
    const byId = new Map(changed.map((s) => [s.id, s]));
    return docNow.current!.shapes.map((s) => byId.get(s.id) ?? s);
  };

  const moveShapes = (e: React.PointerEvent<HTMLElement>, ids: string[]) => {
    const start = docNow.current!.shapes.filter((s) => ids.includes(s.id));
    const box = union(start.map(boundsOf));
    const lines = guidesFor(new Set(ids));
    if (!box) return;
    drags.move<Pick<Draft, "xs" | "ys">>(e, {
      toCanvas: view.toCanvas,
      land: ({ dx, dy, axis }, { alt }) => {
        if (alt) return { dx, dy };
        if (snap) return { dx: snapValue(dx, snap), dy: snapValue(dy, snap) };
        const reach = REACH / view.get().zoom;
        const at = (n: number, by: number, size: number) => [
          n + by,
          n + by + size / 2,
          n + by + size,
        ];
        const x = axis === "y" ? undefined : lineUp(at(box.x, dx, box.w), lines.xs, reach);
        const y = axis === "x" ? undefined : lineUp(at(box.y, dy, box.h), lines.ys, reach);
        return {
          dx: dx + (x?.by ?? 0),
          dy: dy + (y?.by ?? 0),
          xs: x ? [x.line] : [],
          ys: y ? [y.line] : [],
        };
      },
      onStep: ({ dx, dy, xs, ys }) =>
        showShapes({ shapes: withShapes(start.map((s) => moved(s, dx, dy))), xs, ys }),
      onMove: () => {},
      onEnd: saveShapes(),
      say: () => `Moved ${countOf(ids)}`,
    });
  };

  /** A point on the grid, or on another shape's side or middle when that's near. */
  const landPoint = (
    p: { x: number; y: number },
    free: boolean,
    lines: ReturnType<typeof guidesOf>,
  ) => {
    if (free) return { x: p.x, y: p.y, xs: [], ys: [] };
    if (snap) return { x: snapValue(p.x, snap), y: snapValue(p.y, snap), xs: [], ys: [] };
    const reach = REACH / view.get().zoom;
    const x = lineUp([p.x], lines.xs, reach);
    const y = lineUp([p.y], lines.ys, reach);
    return {
      x: p.x + (x?.by ?? 0),
      y: p.y + (y?.by ?? 0),
      xs: x ? [x.line] : [],
      ys: y ? [y.line] : [],
    };
  };

  const resizing = (handle: Handle) => {
    const from = pickedBox!;
    const start = pickedShapes;
    const lines = guidesFor(new Set(picked));
    const shapesIn = (next: Resized) => start.map((s) => resized(s, from, next.box));
    return {
      box: from,
      turn: turned,
      toCanvas: view.toCanvas,
      step: snap || 1,
      land: (p: { x: number; y: number }, { alt }: { alt: boolean }) =>
        landPoint(p, alt || (!!turned && !snap), lines),
      onStep: (next: Resized & Pick<Draft, "xs" | "ys">) =>
        showShapes({
          shapes: withShapes(shapesIn(next)),
          label: label(next.box),
          xs: /[ew]/.test(handle) ? next.xs : [],
          ys: /[ns]/.test(handle) ? next.ys : [],
        }),
      onResize: (next: Resized, reason: "drag" | "key") => {
        if (reason === "key") setShapes(withShapes(shapesIn(next)));
      },
      onEnd: saveShapes(),
      say: (box: Box) => `${tidy(box.w)} by ${tidy(box.h)}`,
    };
  };

  const turnShape = (e: React.PointerEvent<HTMLElement>) => {
    const shape = one!;
    const b = boundsOf(shape);
    const [cx, cy] = [b.x + b.w / 2, b.y + b.h / 2];
    drags.follow(e, {
      onMove: ({ x, y, alt, shift }) => {
        const p = view.toCanvas(x, y);
        const angle = (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90;
        const quarter = Math.round(angle / 45) * 45;
        const to = shift
          ? Math.round(angle / 15) * 15
          : !alt && Math.abs(angle - quarter) < 3
            ? quarter
            : Math.round(angle);
        const rotation = ((((to + 180) % 360) + 360) % 360) - 180;
        showShapes({ shapes: withShapes([{ ...shape, rotation }]), label: `${rotation}°` });
      },
      onEnd: saveShapes(),
    });
  };

  const pickInBox = (e: React.PointerEvent<HTMLElement>) => {
    if (!e.shiftKey) {
      setPicked([]);
      setEntered(null);
    }
    const group = e.shiftKey ? entered : null;
    drags.lasso(e, {
      toCanvas: view.toCanvas,
      items: () =>
        shapes.filter((s) => !hiddenIds.has(s.id)).map((s) => ({ key: s.id, box: boundsOf(s) })),
      expand: (id) => shapesIn(doc, unitAt(doc, id, group).id),
      selected: picked,
      onStep: ({ box, keys }) => draft.set({ marquee: box, picked: keys }),
      onSelect: setPicked,
      onEnd: () => draft.set(null),
    });
  };

  const pressShape = (e: React.PointerEvent<HTMLElement>, shapeId: string) => {
    const deep = e.metaKey || e.ctrlKey;
    const unit = deep
      ? { id: shapeId, within: groupPath(doc, shapeId).at(-1) ?? null }
      : unitAt(doc, shapeId, entered);
    const ids = shapesIn(doc, unit.id);
    const has = ids.every((id) => picked.includes(id));
    let next = picked;
    if (e.shiftKey)
      next = has ? picked.filter((id) => !ids.includes(id)) : [...new Set([...picked, ...ids])];
    else if (!has || (deep && picked.length > ids.length)) next = ids;
    if (unit.within !== entered) enter(unit.within);
    setPicked(next);
    moveShapes(e, next);
  };

  const drawFreehand = (e: React.PointerEvent<HTMLElement>, p: { x: number; y: number }) => {
    const all = docNow.current!.shapes;
    const id = newId();
    let points: [number, number][] = [[p.x, p.y]];
    const shape = (): Shape => ({ id, kind: "path", points, closed: false, ...paint("pen") });
    drags.follow(e, {
      now: true,
      onMove: ({ x, y, shift, event }) => {
        const to = view.toCanvas(x, y);
        const first = points[0]!;
        if (shift) {
          const end = angleEnd(first[0], first[1], to.x, to.y);
          points = [first, [end.x, end.y]];
        } else {
          // Every place the pointer was, not only where it is this frame.
          const passed = event.getCoalescedEvents?.() ?? [];
          const next = [...points];
          for (const at of [...passed.map((c) => view.toCanvas(c.clientX, c.clientY)), to]) {
            const last = next.at(-1)!;
            if (Math.hypot(at.x - last[0], at.y - last[1]) >= 1.5 / view.get().zoom)
              next.push([at.x, at.y]);
          }
          points = next;
        }
        showShapes({ shapes: [...all, shape()] });
      },
      onEnd: saveShapes((did) => setPicked(did && points.length > 1 ? [id] : [])),
    });
  };

  const drawShape = (
    e: React.PointerEvent<HTMLElement>,
    t: "rect" | "ellipse" | "line",
    p: { x: number; y: number },
  ) => {
    const all = docNow.current!.shapes;
    const lines = guidesFor(new Set());
    const from = landPoint(p, e.altKey, lines);
    const id = newId();
    drags.draw<Pick<Draft, "xs" | "ys">>(e, from, {
      toCanvas: view.toCanvas,
      freeShape: t === "line",
      land: (to, { alt }) => landPoint(to, alt, lines),
      onStep: ({ box, point, held, xs, ys }) => {
        if (box.w < 0.5 && box.h < 0.5) return draft.set({ shapes: undefined });
        const end = held.shift ? angleEnd(from.x, from.y, point.x, point.y) : point;
        const { gradient: _gradient, ...linePaint } = paint("line");
        const shape: Shape =
          t === "line"
            ? {
                id,
                kind: t,
                x1: from.x,
                y1: from.y,
                x2: end.x,
                y2: end.y,
                ...linePaint,
                fill: "none",
              }
            : t === "rect"
              ? { id, kind: t, ...box, radius: styles.rect.radius, ...paint(t) }
              : { id, kind: t, ...box, ...paint(t) };
        const size =
          t === "line" ? { ...box, w: Math.abs(end.x - from.x), h: Math.abs(end.y - from.y) } : box;
        showShapes({
          shapes: [...all, shape],
          picked: [id],
          label: label(size),
          xs: held.shift ? [] : xs,
          ys: held.shift ? [] : ys,
        });
      },
      onResize: () => {},
      onEnd: saveShapes((did) => setPicked(did ? [id] : [])),
    });
    setPicked([]);
  };

  const writeText = (p: { x: number; y: number }) => {
    const id = newId();
    const textPaint = paint("text");
    const at = landPoint(p, !snap, guidesOf([]));
    setShapes(
      [
        ...docNow.current!.shapes,
        {
          id,
          kind: "text",
          x: at.x,
          y: at.y,
          text: "",
          font: styles.text.font,
          size: styles.text.fontSize,
          bold: false,
          italic: false,
          ...textPaint,
          fill: textPaint.fill === "none" && !textPaint.gradient ? "#000000" : textPaint.fill,
        },
      ],
      false,
    );
    setPicked([id]);
    setEditing(id);
  };

  const onPress = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("input")) return;
    const p = view.toCanvas(e.clientX, e.clientY);
    if (tool === "select") {
      const shape = (e.target as Element).closest("[data-shape]")?.getAttribute("data-shape");
      if (shape) pressShape(e, shape);
      else pickInBox(e);
    } else if (tool === "pen") drawFreehand(e, p);
    else if (tool === "text") {
      const under = shapeAt(e.currentTarget.ownerDocument, e.clientX, e.clientY);
      const text = shapes.find((s) => s.id === under && s.kind === "text");
      if (!text) return writeText(p);
      setPicked([text.id]);
      setEditing(text.id);
    } else if (tool !== "hand" && tool !== "canvas") drawShape(e, tool, p);
  };

  /** Crops or grows the picture to a box in its own units. */
  const resizeCanvas = (box: Box) => {
    const w = Math.max(1, Math.min(MAX_SIDE, box.w));
    const h = Math.max(1, Math.min(MAX_SIDE, box.h));
    const now = docNow.current!;
    onChange({
      ...now,
      width: w,
      height: h,
      ...((box.x || box.y) && { shapes: now.shapes.map((s) => moved(s, -box.x, -box.y)) }),
    });
  };
  const sizing = {
    box: { x: 0, y: 0, w: doc.width, h: doc.height },
    toCanvas: view.toCanvas,
    keepSides: true,
    fit: wholeBox,
    onStep: ({ box }: Resized) => draft.set({ canvas: box }),
    onResize: ({ box }: Resized) => resizeCanvas(box),
    onEnd: () => draft.set(null),
    say: (box: Box) => `${box.w} by ${box.h}`,
  };

  const deletePicked = () => {
    if (!picked.length) return;
    setShapes(shapes.filter((s) => !picked.includes(s.id)));
    setPicked([]);
  };
  const paste = (piece: Grouped, scope?: string) => {
    const made = pasted(
      docNow.current!,
      piece,
      newId,
      (s) => moved(s, snap || 4, snap || 4),
      scope,
    );
    onChange(made.doc);
    setPicked(made.picked);
    setEntered(scope ?? null);
  };
  const duplicate = () => paste(pieceOf(doc, picked), sharedParent(doc, picked));
  const step1 = (by: 1 | -1) => onChange(arranged(doc, picked, by, false));
  const toEnd = (front: boolean) => onChange(arranged(doc, picked, front ? 1 : -1, true));
  const canGroup = units.length > 1;
  const canUngroup = pickedGroups.length > 0;
  const regroup = (apart: boolean) => {
    if (!(apart ? canUngroup : canGroup)) return;
    onChange(apart ? ungrouped(doc, picked) : grouped(doc, picked, newId()));
    setEntered(sharedParent(doc, picked) ?? null);
  };
  const arrange: Arrange | undefined = picked.length
    ? {
        forward: () => step1(1),
        backward: () => step1(-1),
        front: () => toEnd(true),
        back: () => toEnd(false),
      }
    : undefined;

  const selectAll = () => {
    setPicked(shapes.filter((s) => !hiddenIds.has(s.id)).map((s) => s.id));
    setEntered(null);
    setTool("select");
  };
  const copy = () => remember("copied", pieceOf(doc, picked));
  // Mirrors what's picked, or the whole picture.
  const flip = (across: boolean) => {
    const box = picked.length ? pickedBox : { x: 0, y: 0, w: doc.width, h: doc.height };
    if (!box) return;
    const mirror = (s: Shape) => mirrored(s, box, across);
    if (picked.length) updatePicked(mirror);
    else setShapes(shapes.map(mirror));
  };

  const onKey = (e: KeyboardEvent) => {
    // Escape cancels the drag.
    if (drags.isDragging()) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toUpperCase();
    const nudge = (dx: number, dy: number) =>
      stepMove(dx, dy, {
        onMove: () => updatePicked((s) => moved(s, dx, dy)),
        say: () => `Moved ${countOf(picked)}`,
      });
    const step = e.shiftKey ? 10 : snap || 1;
    if (mod && key === "C" && picked.length) copy();
    else if (mod && key === "X" && picked.length) {
      copy();
      deletePicked();
    } else if (mod && key === "V" && spriteSession.copied.shapes.length)
      paste(spriteSession.copied);
    else if (mod && key === "D" && picked.length) duplicate();
    else if (mod && key === "G") regroup(e.shiftKey);
    else if (mod && key === "A") selectAll();
    else if (mod) return;
    else if (e.shiftKey && e.code === "Digit1") view.fit();
    else if ((e.key === "Delete" || e.key === "Backspace") && picked.length) deletePicked();
    else if (e.key === "Escape") {
      // Steps out of the opened group first.
      if (entered) {
        setPicked(shapesIn(doc, entered));
        setEntered(groupPath(doc, entered).at(-1) ?? null);
      } else setPicked([]);
    } else if (e.key === "ArrowLeft" && picked.length) nudge(-step, 0);
    else if (e.key === "ArrowRight" && picked.length) nudge(step, 0);
    else if (e.key === "ArrowUp" && picked.length) nudge(0, -step);
    else if (e.key === "ArrowDown" && picked.length) nudge(0, step);
    else {
      const match = TOOLS.find((t) => t.key === key);
      if (!match || e.altKey) return;
      pickTool(match.tool);
    }
    e.preventDefault();
    e.stopPropagation();
  };

  // With a drawing tool, the inputs are that tool's and also change the picked shapes it makes;
  // with Select, they're the picked shapes'.
  const drawing = isDrawing(tool) ? tool : null;
  const targets = drawing
    ? pickedShapes.filter((s) => s.kind === TOOL_KIND[drawing])
    : pickedShapes;
  const shown: VectorStyle | null = drawing
    ? { ...styles[drawing], ...(targets[0] && styleOf(targets[0])) }
    : targets[0]
      ? { ...styles.rect, ...styleOf(targets[0]) }
      : null;
  const setStyle = (patch: Partial<VectorStyle>, commit = true) => {
    if (drawing) {
      const next = { ...vectorStyles[drawing], ...patch };
      if ("gradient" in patch && !patch.gradient) delete next.gradient;
      setVectorStyle(drawing, next);
      setStyles({ ...vectorStyles });
    }
    const ids = targets.map((s) => s.id);
    if (ids.length)
      updateWhere(
        (s) => ids.includes(s.id),
        (s) => restyled(s, patch),
        commit,
      );
  };
  const kinds = new Set<ShapeKind>(drawing ? [TOOL_KIND[drawing]] : targets.map((s) => s.kind));
  const showsFill = drawing ? drawing !== "line" && drawing !== "pen" : targets.some(hasFill);
  const showsStroke = !kinds.has("image") || kinds.size > 1;
  const showsAlign = drawing ? drawing === "rect" || drawing === "ellipse" : targets.some(isClosed);
  const editingShape = shapes.find((s) => s.id === editing);
  const finishText = (value: string) => {
    const id = editing;
    setEditing(null);
    if (!id) return;
    const all = docNow.current!.shapes;
    if (all.some((s) => s.id === id && s.kind === "text" && s.text && s.text === value)) return;
    if (!value.trim()) {
      setShapes(all.filter((s) => s.id !== id));
      setPicked([]);
      return;
    }
    setShapes(all.map((s) => (s.id === id && s.kind === "text" ? { ...s, text: value } : s)));
  };

  const rowsOf = (nodes: VectorNode[], depth: number, inHidden: boolean): LayerRow[] =>
    [...nodes].reverse().flatMap((node): LayerRow[] => {
      if ("shape" in node) {
        const s = node.shape;
        return [
          {
            id: s.id,
            name: shapeName(s),
            hidden: !!s.hidden,
            icon: KIND_ICONS[s.kind],
            depth,
            inHidden,
          },
        ];
      }
      const g = node.group;
      const open = openGroups.includes(g.id);
      return [
        {
          id: g.id,
          name: groupName(g),
          hidden: !!g.hidden,
          icon: open ? <RiFolderOpenLine /> : <RiFolderLine />,
          depth,
          inHidden,
          open,
        },
        ...(open ? rowsOf(node.children, depth + 1, inHidden || !!g.hidden) : []),
      ];
    });
  const rows = rowsOf(tree, 0, false);
  const pickedRows = rows
    .filter((r) => shapesIn(doc, r.id).every((id) => picked.includes(id)))
    .map((r) => r.id);
  const selectRow = (id: string, how: "only" | "toggle" | "range") => {
    const own = shapesIn(doc, id);
    if (how === "toggle")
      setPicked(
        pickedRows.includes(id)
          ? picked.filter((p) => !own.includes(p))
          : [...new Set([...picked, ...own])],
      );
    else if (how === "range" && pickedRows.length) {
      const ids = rows.map((r) => r.id);
      const from = ids.indexOf(lastRow.current ?? pickedRows[0]!);
      const to = ids.indexOf(id);
      const range = ids.slice(Math.min(from, to), Math.max(from, to) + 1);
      setPicked([...new Set([...picked, ...range.flatMap((r) => shapesIn(doc, r))])]);
    } else setPicked(own);
    lastRow.current = id;
    setEntered(groupPath(doc, id).at(-1) ?? null);
    if (tool !== "select") setTool("select");
  };
  const pickTool = (t: Tool) => {
    if (t === "canvas") pickNone();
    setTool(t);
  };
  /** Changes a shape's or a group's own name or visibility. */
  const relabel = (
    id: string,
    patch: <T extends { name?: string; hidden?: boolean }>(of: T) => T,
  ) =>
    onChange({
      ...doc,
      shapes: shapes.map((s) => (s.id === id ? patch(s) : s)),
      ...(doc.groups && { groups: doc.groups.map((g) => (g.id === id ? patch(g) : g)) }),
    });

  const actions: SpriteActions = {
    flip,
    fit: view.fit,
    selectAll,
    hasPicked: () => picked.length > 0,
    copy,
    cut: () => {
      copy();
      deletePicked();
    },
    paste: () => paste(spriteSession.copied),
    canPaste: () => spriteSession.copied.shapes.length > 0,
    remove: deletePicked,
    duplicate,
    resizeCanvas: () => pickTool("canvas"),
    crop: () => setCropping(`data:image/svg+xml,${encodeURIComponent(writeSvg(docNow.current!))}`),
  };
  useEffect(() => {
    activeSprite.set(actions);
  });
  useEffect(() => () => activeSprite.set(null), []);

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
              width={doc.width}
              height={doc.height}
              max={MAX_SIDE}
              onChange={(w, h) => resizeCanvas({ x: 0, y: 0, w, h })}
            />
          ) : (
            shown && (
              <VectorOptions
                shown={shown}
                showsFill={showsFill}
                showsStroke={showsStroke}
                showsAlign={showsAlign}
                showsRadius={tool === "rect" || one?.kind === "rect"}
                showsText={tool === "text" || one?.kind === "text"}
                one={tool === "select" ? one : undefined}
                setStyle={setStyle}
                update={updatePicked}
              />
            )
          )
        }
        actions={
          <>
            {editingShape?.kind === "text" && (
              <TypingKeys onCancel={() => finishText(editingShape.text)} />
            )}
            {picked.length > 0 && !editing && (
              <>
                <ArrangeButton
                  label={alt ? "Bring to Front" : "Bring Forward"}
                  icon={alt ? <RiBringToFront /> : <RiBringForward />}
                  onClick={(far) => (far ? toEnd(true) : step1(1))}
                />
                <ArrangeButton
                  label={alt ? "Send to Back" : "Send Backward"}
                  icon={alt ? <RiSendToBack /> : <RiSendBackward />}
                  onClick={(far) => (far ? toEnd(false) : step1(-1))}
                />
                {(canGroup || canUngroup) && (
                  <Hint label={canGroup ? "Group (⌘G)" : "Ungroup (⇧⌘G)"}>
                    <ToolbarButton
                      size="icon-sm"
                      variant="ghost"
                      aria-label={canGroup ? "Group" : "Ungroup"}
                      onClick={() => regroup(!canGroup)}
                    >
                      {canGroup ? <RiGroupLine /> : <UngroupIcon />}
                    </ToolbarButton>
                  </Hint>
                )}
                <Hint label="Duplicate (⌘D)">
                  <ToolbarButton
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Duplicate"
                    onClick={duplicate}
                  >
                    <RiFileCopyLine />
                  </ToolbarButton>
                </Hint>
                <Hint label="Delete">
                  <ToolbarButton
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Delete"
                    onClick={deletePicked}
                  >
                    <RiDeleteBinLine />
                  </ToolbarButton>
                </Hint>
              </>
            )}
            <Hint label={picked.length ? "Flip Selection Horizontal" : "Flip Horizontal"}>
              <ToolbarButton
                size="icon-sm"
                variant="ghost"
                aria-label="Flip Horizontal"
                onClick={() => flip(true)}
              >
                <RiFlipHorizontalLine />
              </ToolbarButton>
            </Hint>
            <Hint label={picked.length ? "Flip Selection Vertical" : "Flip Vertical"}>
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
          </>
        }
        controls={
          <>
            <span className="shrink-0 px-1 text-muted-fg tabular-nums">
              {doc.width}×{doc.height}
            </span>
            <SnapToggle
              on={snapOn}
              onOnChange={setSnapOn}
              amount={`${snapSize} px`}
              amounts={SNAPS.map((s) => s.label)}
              onAmount={(label) => {
                const found = SNAPS.find((s) => s.label === label);
                if (!found) return;
                remember("snapSize", found.size);
                setSnapSizeState(found.size);
                setSnapOn(true);
              }}
            />
            <Hint label="Show Grid">
              <Toggle
                size="sm"
                aria-label="Show Grid"
                pressed={showGrid}
                onPressedChange={(on) => {
                  remember("showGrid", on);
                  setShowGridState(on);
                }}
              >
                <RiGridLine />
              </Toggle>
            </Hint>
            <ZoomButtons view={view} />
            <CheckerToggle />
          </>
        }
        side={
          <>
            <Swatches
              colors={shapeColors(shapes, 20)}
              color={showsFill ? shown?.fill : shown?.stroke}
              onPick={(color) =>
                setStyle(showsFill ? { fill: color, gradient: undefined } : { stroke: color })
              }
            />
            <LayersPanel
              rows={rows}
              selected={pickedRows}
              onSelect={selectRow}
              onMove={(ids, to) => {
                // The list runs front to back, so "before" a row is in front of it.
                const where =
                  to && ({ before: "above", after: "below", into: "into" } as const)[to.where];
                onChange(movedTo(doc, ids, to && where && { id: to.id, where }));
              }}
              onToggleOpen={(id) =>
                setOpenGroups((open) =>
                  open.includes(id) ? open.filter((g) => g !== id) : [...open, id],
                )
              }
              onToggleHidden={(id) =>
                relabel(id, (of) => {
                  const next = { ...of };
                  if (of.hidden) delete next.hidden;
                  else next.hidden = true;
                  return next;
                })
              }
              onRename={(id, name) =>
                relabel(id, (of) => {
                  const next = { ...of };
                  if (name.trim()) next.name = name.trim().slice(0, 100);
                  else delete next.name;
                  return next;
                })
              }
              arrange={arrange}
              onGroup={canGroup ? () => regroup(false) : undefined}
              onUngroup={canUngroup ? () => regroup(true) : undefined}
              background={{ picked: tool === "canvas", onPick: () => pickTool("canvas") }}
            />
          </>
        }
      >
        <CanvasFrame
          view={view}
          hand={tool === "hand"}
          onCancel={drags.cancel}
          className={isDrawing(tool) ? "cursor-crosshair" : "cursor-default"}
          onPointerDown={onPress}
          onDoubleClick={(e) => {
            const id = shapeAt(e.currentTarget.ownerDocument, e.clientX, e.clientY);
            if (!id || tool !== "select") return;
            const unit = unitAt(doc, id, entered);
            if (unit.id !== id) {
              enter(unit.id);
              setPicked(shapesIn(doc, unitAt(doc, id, unit.id).id));
            } else if (shapes.find((s) => s.id === id)?.kind === "text") setEditing(id);
          }}
        >
          <VectorStage
            asset={asset}
            doc={doc}
            draft={draft}
            picked={picked}
            hidden={hiddenIds}
            editing={editing}
          >
            {showGrid && snap > 0 && (
              <GridLines view={view} width={doc.width} height={doc.height} step={snap} />
            )}
          </VectorStage>
          {tool === "select" && !editing && (
            <PickedHandles
              view={view}
              draft={draft}
              shapes={pickedShapes.filter((s) => !hiddenIds.has(s.id))}
              onPress={(handle, e) => drags.resize(e, handle, resizing(handle))}
              onKey={(handle, e) => resizeKey(e, handle, resizing(handle))}
              onTurn={turnShape}
            />
          )}
          {tool === "canvas" && (
            <LiveEdge draft={draft} width={doc.width} height={doc.height}>
              <BoxHandles
                view={view}
                box={sizing.box}
                onPress={(handle, e) => drags.resize(e, handle, sizing)}
                onKey={(handle, e) => resizeKey(e, handle, sizing)}
              />
            </LiveEdge>
          )}
          {editingShape?.kind === "text" && (
            <TextEditor key={editingShape.id} shape={editingShape} onDone={finishText} />
          )}
        </CanvasFrame>
      </SpriteLayout>
      {cropping && (
        <CropDialog src={cropping} onCrop={resizeCanvas} onClose={() => setCropping(null)} />
      )}
    </>
  );
}

/** An arrange button whose Option/Alt version goes all the way. */
function ArrangeButton({
  label,
  icon,
  onClick,
}: {
  label: string;
  icon: ReactNode;
  onClick: (far: boolean) => void;
}) {
  return (
    <Hint label={label}>
      <ToolbarButton
        size="icon-sm"
        variant="ghost"
        aria-label={label}
        onClick={(e) => onClick(e.altKey)}
      >
        {icon}
      </ToolbarButton>
    </Hint>
  );
}

/** Remix Icon has no ungroup, so this is its group icon with a line through it. */
function UngroupIcon() {
  return (
    <span className="relative">
      <RiGroupLine />
      <span className="absolute top-1/2 left-1/2 h-[1.5px] w-[1.2em] -translate-1/2 rotate-45 rounded-full bg-current" />
    </span>
  );
}

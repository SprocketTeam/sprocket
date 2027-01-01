import { createElement, memo, useId, useState, type ReactNode } from "react";
import type { Asset } from "../../../project/model.ts";
import {
  boundsOf,
  shapeNodes,
  textBox,
  type Shape,
  type SvgNode,
  type VectorDoc,
} from "../../../project/vector.ts";
import { pickedNodes, treeOf, withTree } from "../../../project/vectorGroups.ts";
import { BoxHandles } from "@sprocket/ui/chrome/box-handles";
import { union, type Box } from "@sprocket/ui/lib/canvas-box";
import { px, type CanvasView } from "@sprocket/ui/lib/canvas-view";
import { CanvasText } from "./CanvasText.tsx";
import { OnionSkin } from "./OnionSkin.tsx";
import { BoxAt, CanvasEdge, DragLabel, Picture } from "./Stage.tsx";
import type { VectorDraft } from "./vectorDraft.ts";

interface DraftStore {
  useValue: () => VectorDraft | null;
}

/** One drawn SVG node as React elements; attribute names are already React's. */
function renderNode(node: SvgNode | string, key: string | number, extra?: object): ReactNode {
  if (typeof node === "string") return node;
  return createElement(
    node.tag,
    { key, ...node.attrs, ...extra },
    node.children?.map((child, i) => renderNode(child, i)),
  );
}

const ShapeView = memo(function ShapeView({
  shape,
  prefix,
  hidden,
}: {
  shape: Shape;
  prefix: string;
  hidden: boolean;
}) {
  const { defs, node } = shapeNodes(shape, prefix);
  return (
    <>
      {defs.length > 0 && <defs>{defs.map((d, i) => renderNode(d, i))}</defs>}
      {renderNode(node, "shape", {
        "data-shape": shape.id,
        style: hidden ? { visibility: "hidden" } : undefined,
        // Thin and unfilled shapes are still easy to grab.
        pointerEvents: "visiblePainted",
      })}
    </>
  );
});

const turnAbout = (rotation: number, b: Box) =>
  rotation ? `rotate(${rotation} ${b.x + b.w / 2} ${b.y + b.h / 2})` : undefined;

/** The shapes, and what's drawn over them. Only this follows a drag, and in it only what changes. */
export function VectorStage({
  asset,
  doc: saved,
  draft,
  picked: chosen,
  hidden,
  editing,
  children,
}: {
  asset: Asset;
  doc: VectorDoc;
  draft: DraftStore;
  picked: string[];
  hidden: ReadonlySet<string>;
  editing: string | null;
  children: ReactNode;
}) {
  const live = draft.useValue();
  const doc = live?.shapes ? { ...saved, shapes: live.shapes } : saved;
  const picked = live?.picked ?? chosen;
  const units = picked.length ? pickedNodes(treeOf(doc), picked) : [];
  const prefix = `v${useId().replace(/[^\w-]/g, "")}-`;
  return (
    <Picture width={doc.width} height={doc.height}>
      <OnionSkin asset={asset} />
      <svg
        role="img"
        aria-label={asset.name}
        viewBox={`0 0 ${doc.width} ${doc.height}`}
        className="absolute inset-0 size-full overflow-visible"
      >
        {doc.backdrop && (
          <image
            href={doc.backdrop}
            width={doc.width}
            height={doc.height}
            preserveAspectRatio="none"
            className="pointer-events-none"
          />
        )}
        {doc.shapes.map(
          (s) =>
            !hidden.has(s.id) && (
              <ShapeView key={s.id} shape={s} prefix={prefix} hidden={s.id === editing} />
            ),
        )}
        {units.map((unit) => {
          const own = withTree({ shapes: [] as Shape[] }, [unit]).shapes;
          const b = union(own.filter((s) => !hidden.has(s.id)).map(boundsOf));
          if (!b) return null;
          const id = "shape" in unit ? unit.shape.id : unit.group.id;
          // Text being typed has its own box, which grows with it.
          if (id === editing) return null;
          return (
            <rect
              key={`outline-${id}`}
              transform={turnAbout("shape" in unit ? unit.shape.rotation : 0, b)}
              x={b.x}
              y={b.y}
              width={b.w}
              height={b.h}
              fill="none"
              stroke="var(--info)"
              strokeWidth={1}
              strokeDasharray="3 3"
              vectorEffect="non-scaling-stroke"
              className="pointer-events-none"
            />
          );
        })}
      </svg>
      {children}
      {live?.xs?.map((x) => (
        <span
          key={`x${x}`}
          className="pointer-events-none absolute top-0 h-full w-px bg-destructive"
          style={{ left: px(x) }}
        />
      ))}
      {live?.ys?.map((y) => (
        <span
          key={`y${y}`}
          className="pointer-events-none absolute left-0 h-px w-full bg-destructive"
          style={{ top: px(y) }}
        />
      ))}
      {live?.marquee && (
        <BoxAt
          box={live.marquee}
          className="pointer-events-none absolute border border-info bg-info/10"
        />
      )}
    </Picture>
  );
}

/** The handles around what's picked: eight to resize it, and one above a single shape to turn it. */
export function PickedHandles({
  view,
  draft,
  shapes,
  onPress,
  onKey,
  onTurn,
}: {
  view: CanvasView;
  draft: DraftStore;
  shapes: Shape[];
  onTurn: (e: React.PointerEvent<HTMLElement>) => void;
} & Pick<React.ComponentProps<typeof BoxHandles>, "onPress" | "onKey">) {
  const live = draft.useValue();
  const ids = new Set(shapes.map((s) => s.id));
  const shown = live?.shapes?.filter((s) => ids.has(s.id)) ?? shapes;
  const box = union(shown.map(boundsOf));
  if (!box || live?.marquee) return null;
  const rotation = shown.length === 1 ? shown[0]!.rotation : 0;
  const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
  // Placed from the middle, so one turned shape's handles turn with it.
  const own = { x: -box.w / 2, y: -box.h / 2, w: box.w, h: box.h };
  return (
    <div
      className="absolute"
      style={{ left: px(cx), top: px(cy), rotate: rotation ? `${rotation}deg` : undefined }}
    >
      <BoxAt box={own} className="pointer-events-none absolute border border-info">
        {live?.label && <DragLabel turned={rotation}>{live.label}</DragLabel>}
      </BoxAt>
      <BoxHandles view={view} box={own} onPress={onPress} onKey={onKey} />
      {shown.length === 1 && (
        <button
          type="button"
          aria-label="Turn"
          className="absolute size-2.5 -translate-x-1/2 -translate-y-[1.625rem] cursor-grab touch-none rounded-full border border-info bg-white outline-none before:absolute before:top-full before:left-1/2 before:h-3.5 before:w-px before:bg-info after:absolute after:-inset-1.5 focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing pointer-coarse:after:-inset-3"
          style={{ left: 0, top: px(own.y) }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            onTurn(e);
          }}
        />
      )}
    </div>
  );
}

export function LiveEdge({
  draft,
  ...props
}: { draft: DraftStore } & Omit<React.ComponentProps<typeof CanvasEdge>, "live">) {
  return <CanvasEdge live={draft.useValue()?.canvas} {...props} />;
}

export function TextEditor({
  shape,
  onDone,
}: {
  shape: Extract<Shape, { kind: "text" }>;
  onDone: (text: string) => void;
}) {
  const [value, setValue] = useState(shape.text);
  const box = textBox({ ...shape, text: value });
  return (
    <CanvasText
      x={shape.x}
      y={shape.y}
      width={box.w}
      value={value}
      onChange={setValue}
      onConfirm={() => onDone(value)}
      onCancel={() => onDone(shape.text)}
      style={{
        transform: shape.rotation ? `rotate(${shape.rotation}deg)` : undefined,
        transformOrigin: `${px(box.w / 2)} ${px(box.h / 2)}`,
        fontFamily: shape.font,
        fontStyle: shape.italic ? "italic" : undefined,
        fontWeight: shape.bold ? "bold" : undefined,
        fontSize: px(shape.size),
        lineHeight: 1.2,
        color: shape.fill === "none" ? "#000" : shape.fill,
      }}
    />
  );
}

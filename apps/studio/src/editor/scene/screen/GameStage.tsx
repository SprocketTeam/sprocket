import { cn } from "@sprocket/ui/lib/utils";
import { useEffect } from "react";
import { type CameraView, type PropValue } from "../../../project/model.ts";
import { store } from "../../../project/store.ts";
import { useWheelZoom } from "../wheelZoom.ts";
import { type Shown } from "../drawPlan.ts";
import { Stage } from "./Stage.tsx";
import { useSize } from "./useSize.ts";
import { fitScale } from "./fitScale.ts";
import type { Screen } from "./types.ts";

export function GameStage({
  selectAs,
  props: p,
  shown,
  selectedId,
  screen,
  onPress,
  zoom,
  onZoom,
  onFit,
  camera,
}: {
  selectAs: string;
  props: Record<string, PropValue>;
  shown: Shown[];
  selectedId?: string;
  screen: Screen;
  onPress: (x: number, y: number) => void;
  zoom?: number | "fill";
  onZoom?: (zoom: number) => void;
  onFit?: (fits: { fit: number; fill: number }) => void;
  camera?: CameraView | null;
}) {
  const [ref, room] = useSize();
  const w = Math.max(1, Number(p.width));
  const h = Math.max(1, Number(p.height));
  const fit = fitScale(Math.min(room.width / w, room.height / h) || 1, p.wholeScale === true);
  const fill = Math.max(room.width / w, room.height / h) || 1;
  // Zoomed in or out, the screen keeps its own size and the panel scrolls.
  const expand = p.stretch === "expand" && zoom === undefined;
  const scale = zoom === "fill" ? fill : (zoom ?? fit);
  useEffect(() => onFit?.({ fit, fill }), [fit, fill, onFit]);
  useWheelZoom(ref, scale, onZoom);
  const shownW = expand && room.width ? Math.round(room.width / scale) : w;
  const shownH = expand && room.height ? Math.round(room.height / scale) : h;

  return (
    <div
      ref={ref}
      className={cn(
        "flex size-full",
        // Filling crops evenly on both sides; otherwise an oversized screen scrolls from its corner.
        zoom === "fill"
          ? "items-center justify-center overflow-hidden"
          : "items-center-safe justify-center-safe",
        zoom !== "fill" && (onZoom ? "overflow-auto p-6" : "overflow-hidden"),
      )}
    >
      <div
        className={cn(
          "relative shrink-0 overflow-hidden rounded-md shadow-lg",
          selectAs === selectedId && "outline-2 outline-offset-2 outline-info",
          screen.ring && "ring-2 ring-success/60",
        )}
        style={{ width: shownW * scale, height: shownH * scale }}
        // Nodes select on pointerdown and stop it; a click here would land after and pick the root.
        onPointerDown={(e) => {
          if (selectedId === undefined) return;
          e.stopPropagation();
          store.select(selectAs);
        }}
      >
        <Stage
          parentId={selectAs}
          width={shownW}
          height={shownH}
          scale={scale}
          background={String(p.background)}
          smoothing={p.smoothing !== false}
          shown={shown}
          selectedId={selectedId}
          onPress={onPress}
          className="absolute top-0 left-0"
          camera={camera}
        />
      </div>
    </div>
  );
}

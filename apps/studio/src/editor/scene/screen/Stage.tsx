import { cn } from "@sprocket/ui/lib/utils";
import { memo, useContext } from "react";
import { type CameraView } from "../../../project/model.ts";
import { droppedAssetIds, hasAssetDrag } from "../../../project/assets.ts";
import { store } from "../../../project/store.ts";
import { ScreenChild } from "../node2d/Node2DView.tsx";
import { useDrawPlan, type Shown, type StagePass } from "../drawPlan.ts";
import { ViewZoom } from "../viewZoom.ts";
import { nudge } from "../nudge.ts";
import { cursorHidden, gameCursor, pointerMoved } from "../cursor.ts";
import { lookedAt, worldAt } from "../camera.ts";
import { gameShake } from "../shake.ts";
import { clickThrough, holdControls, pressThrough } from "../clickThrough.ts";

const DrawPass = memo(function DrawPass({
  shown,
  selectedId,
  layer,
  pass,
}: {
  shown: readonly Shown[];
  selectedId?: string;
  layer: "world" | "screen";
  pass?: StagePass;
}) {
  return shown
    .toReversed()
    .map((s) => (
      <ScreenChild
        key={`${pass?.key ?? layer}/${s.key}`}
        shown={s}
        selectedId={selectedId}
        top
        layer={layer}
        pass={pass}
      />
    ));
});

// The camera moves the world with one style, so nodes don't redraw as it moves. Nodes that scroll
// less than the camera read where its view starts from --view-x and --view-y.
function scrollStyle(camera: CameraView, width: number, height: number): React.CSSProperties {
  const { x, y } = lookedAt(camera);
  return {
    transform: `translate(${width / 2}px, ${height / 2}px) scale(${camera.zoom}) rotate(${-camera.rotation}deg) translate(${-x}px, ${-y}px)`,
    willChange: "transform",
    "--view-x": `${x - width / 2 / camera.zoom}px`,
    "--view-y": `${y - height / 2 / camera.zoom}px`,
  };
}

export function Stage({
  parentId,
  width,
  height,
  scale,
  background,
  smoothing = true,
  shown,
  selectedId,
  onPress,
  className,
  camera,
}: {
  parentId: string;
  width: number;
  height: number;
  scale: number;
  background: string;
  smoothing?: boolean;
  shown: Shown[];
  selectedId?: string;
  onPress: (x: number, y: number) => void;
  className?: string;
  camera?: CameraView | null;
}) {
  const editing = selectedId !== undefined;
  const noCursor = cursorHidden.useValue() && !editing;
  const cursor = gameCursor.useValue();
  const shake = gameShake.useValue();
  const customCursor = !editing && !noCursor && cursor !== "";
  const zoom = useContext(ViewZoom) * scale * (camera?.zoom ?? 1);
  // One pass per draw layer and order, then the controls on the screen, then the handles on top.
  const plan = useDrawPlan(shown, selectedId);
  // Each pass is memoized, so a moving camera doesn't redraw the nodes.
  const world = plan.world.map((pass) => (
    <DrawPass key={pass.key} shown={shown} selectedId={selectedId} layer="world" pass={pass} />
  ));
  const handles = plan.handles && (
    <DrawPass shown={shown} selectedId={selectedId} layer="world" pass={plan.handles} />
  );
  const onScreen = <DrawPass shown={shown} selectedId={selectedId} layer="screen" />;
  // In game pixels of the scene, so with a camera a press says where in the world it landed.
  const at = (e: React.MouseEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    const sx = (e.clientX - box.left) / scale;
    const sy = (e.clientY - box.top) / scale;
    if (!camera) return { x: Math.round(sx), y: Math.round(sy) };
    const world = worldAt(camera, { x: sx - width / 2, y: sy - height / 2 });
    return { x: Math.round(world.x), y: Math.round(world.y) };
  };
  return (
    <div
      data-stage
      data-game={editing ? undefined : ""}
      tabIndex={-1}
      className={cn(
        "origin-top-left overflow-hidden outline-none",
        noCursor && "cursor-none! **:cursor-none!",
        customCursor && "cursor-(--game-cursor)! **:cursor-(--game-cursor)!",
        className,
      )}
      onPointerMove={editing ? undefined : pointerMoved}
      onKeyDown={(e) => selectedId && nudge(e, selectedId)}
      style={
        {
          width,
          height,
          background,
          // Pictures inherit it.
          ...(!smoothing && { imageRendering: "pixelated" }),
          transform: `scale(${scale})`,
          ...(customCursor && { "--game-cursor": cursor }),
        } as React.CSSProperties
      }
      onPointerDown={(e) => {
        const { x, y } = at(e);
        onPress(x, y);
      }}
      onPointerDownCapture={editing ? (e) => pressThrough(e, selectedId) : undefined}
      onMouseDownCapture={editing ? holdControls : undefined}
      onClickCapture={editing ? clickThrough : undefined}
      onDoubleClickCapture={editing ? clickThrough : undefined}
      // An image dropped on an empty spot becomes a Sprite there, as in Godot.
      onDragOver={(e) => {
        if (!editing || e.defaultPrevented || !hasAssetDrag(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(e) => {
        if (!editing || e.defaultPrevented) return;
        if (store.dropSprites(parentId, droppedAssetIds(e), at(e))) e.preventDefault();
      }}
    >
      <ViewZoom value={zoom}>
        {camera ? (
          <div
            className="absolute top-0 left-0 size-0"
            style={{
              ...scrollStyle(camera, width, height),
              translate: `${shake.x}px ${shake.y}px`,
            }}
          >
            {world}
            {handles}
          </div>
        ) : editing ? (
          world
        ) : (
          <div className="absolute inset-0">{world}</div>
        )}
        {onScreen}
        {!camera && handles}
      </ViewZoom>
    </div>
  );
}

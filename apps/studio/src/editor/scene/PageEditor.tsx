import { cn } from "@sprocket/ui/lib/utils";
import { useEffect, useRef, useState } from "react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import type { Scene } from "../../project/model.ts";
import { isInsideInstance } from "../../project/instances.ts";
import { store } from "../../project/store.ts";
import { appSurface } from "../shell/surfaces.ts";
import { useZoomTarget } from "../shell/zoomTargets.ts";
import { isSelectAll, isTyping } from "@sprocket/ui/lib/row-list";
import { selectAllNodes, useOtherPicked } from "./nodeSelection.ts";
import { clickThrough, pickedAt, pressThrough } from "./clickThrough.ts";
import { pageBackground } from "./gameScene.ts";
import { leaveGroup, useGroupScene } from "./groupEdit.ts";
import { inLiveGroup, leaveLiveGroup, useLiveGroup } from "./liveGroup.ts";
import { PageHandles } from "./PageHandles.tsx";
import { nodeAt, usePageOutlines } from "./pageOutlines.ts";
import { useDeviceFit } from "./deviceFit.ts";
import { DrawsOutlines, editingText } from "./screen/inlineEdit.ts";
import { ScreenView } from "./screen/ScreenView.tsx";
import { stepFrom, useWheelZoom, type Zoom } from "./wheelZoom.ts";

/** A page in the Page Editor: click to select, hover to see what a click picks, double-click to type
 * a node's text in place, pinch or Ctrl-wheel to zoom. */
export function PageEditor({
  scene,
  selectedId,
  scale,
  onZoom,
  editable,
}: {
  scene: Scene;
  selectedId: string;
  scale: number;
  onZoom: (zoom: Zoom) => void;
  /** Off in lessons that teach pages in code: the page only shows. */
  editable: boolean;
}) {
  const page = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const { size, scale: fit } = useDeviceFit(page, true);
  const [hoverId, setHover] = useState<string | null>(null);
  const using = useLiveGroup();
  const typing = editingText.useValue() !== null;
  const shownHover = editable && !typing && hoverId !== selectedId ? hoverId : null;
  const boxes = usePageOutlines(page, content, shownHover, selectedId || null, useOtherPicked());
  useWheelZoom(page, scale, onZoom);
  useZoomTarget(page, {
    zoom: (dir) => onZoom(stepFrom(scale, dir)),
    reset: () => onZoom("fit"),
  });
  useGroupScene(scene.id, page);
  // The game's keys only reach its surfaces.
  useEffect(() => {
    if (!using) return;
    page.current?.focus({ preventScroll: true });
    return appSurface(page.current);
  }, [using]);
  // Typing ends when its node stops being the selected one, even if it went away without a blur.
  useEffect(() => {
    const id = editingText.get();
    if (id && id !== selectedId) editingText.set(null);
  }, [selectedId]);
  useEffect(() => () => editingText.set(null), []);

  // Picking a node elsewhere (Hierarchy, HTML view) scrolls it into view here.
  useEffect(() => {
    const el = page.current;
    const node = el && selectedId ? nodeAt(el, selectedId) : null;
    if (!el || !node) return;
    const view = el.getBoundingClientRect();
    const at = node.getBoundingClientRect();
    if (
      at.bottom < view.top ||
      at.top > view.bottom ||
      at.right < view.left ||
      at.left > view.right
    )
      node.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selectedId]);

  const track = (e: React.PointerEvent) => {
    if (e.buttons) return;
    const el = content.current;
    if (el && inLiveGroup(e.target as Element)) setHover(null);
    else if (el) setHover(pickedAt(el, e.clientX, e.clientY, selectedId, e.altKey));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (using) return;
    if (isSelectAll(e) && !isTyping(e.target)) {
      e.preventDefault();
      if (editable && scene.root) selectAllNodes(scene.root);
      return;
    }
    if (e.key === "Escape" && !isTyping(e.target)) {
      if (!leaveGroup()) store.deselect();
      e.preventDefault();
    }
    // Alt-Up and Alt-Down reorder within the parent, as in the Hierarchy; flowed nodes don't drag.
    if (
      editable &&
      e.altKey &&
      (e.key === "ArrowUp" || e.key === "ArrowDown") &&
      selectedId &&
      selectedId !== scene.root?.id &&
      !isInsideInstance(selectedId)
    ) {
      e.preventDefault();
      setHover(null);
      store.moveNode(selectedId, e.key === "ArrowUp" ? -1 : 1);
    }
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <div
            ref={page}
            tabIndex={-1}
            className={cn(
              "relative size-full overflow-auto bg-background outline-none",
              // Keeps a running Dialog's backdrop in this view.
              using && "[contain:layout]",
              size && "p-4",
            )}
            onClick={(e) => {
              if (!(e.target as Element).closest("[data-node]")) leaveGroup(true);
            }}
            onKeyDownCapture={(e) => {
              if (!using || e.key !== "Escape") return;
              e.preventDefault();
              e.stopPropagation();
              leaveLiveGroup();
            }}
            onKeyDown={onKeyDown}
            onPointerMove={editable ? track : undefined}
            onPointerDown={() => setHover(null)}
            onPointerLeave={() => setHover(null)}
          />
        }
      >
        <div
          ref={content}
          className={cn(
            "isolate flex flex-col *:flex-auto min-h-full cursor-default bg-white scheme-light text-[15px] text-zinc-900 outline-none select-none",
            size && "mx-auto rounded-xl shadow-lg",
            !editable && "pointer-events-none",
          )}
          style={{
            background: pageBackground(scene),
            ...(size && { width: size.width, minHeight: size.height }),
            zoom: scale * fit === 1 ? undefined : scale * fit,
          }}
          onPointerDownCapture={(e) => pressThrough(e, selectedId)}
          onClickCapture={clickThrough}
          onDoubleClickCapture={clickThrough}
        >
          <DrawsOutlines value>
            <ScreenView scene={scene} selectedId={selectedId} />
          </DrawsOutlines>
        </div>
        {boxes.hover && (
          <div
            aria-hidden
            className="pointer-events-none absolute rounded-[2px] border border-info/70"
            style={boxes.hover}
          />
        )}
        {boxes.picked.map(
          (box, i) =>
            box && (
              <div
                key={i}
                aria-hidden
                className="pointer-events-none absolute rounded-[2px] border border-info"
                style={box}
              />
            ),
        )}
        {boxes.selected && (
          <div
            aria-hidden
            className="pointer-events-none absolute rounded-[3px] border-2 border-info"
            style={boxes.selected}
          />
        )}
        {boxes.selected && editable && !typing && !using && (
          <PageHandles scene={scene} id={selectedId} page={page} box={boxes.selected} />
        )}
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-52">
        <ContextMenuItem onClick={() => onZoom("fit")}>Zoom to Fit</ContextMenuItem>
        <ContextMenuItem onClick={() => onZoom(1)}>Actual Size</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

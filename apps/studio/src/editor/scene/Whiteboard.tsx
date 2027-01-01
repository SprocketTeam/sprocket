import { RiHand } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useSetting } from "../../settings.ts";
import { ZoomControls } from "@sprocket/ui/chrome/canvas-frame";
import { ToolbarSeparator } from "@sprocket/ui/chrome/toolbar";
import { Toggle } from "@sprocket/ui/chrome/toggle";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import {
  isA,
  isPrefab,
  PROJECT_SETTINGS,
  SCENE_SETTINGS,
  settingsOf,
  type Scene,
} from "../../project/model.ts";
import { droppedAssetIds, hasAssetDrag } from "../../project/assets.ts";
import { expandTree } from "../../project/instances.ts";
import { store, useStudio } from "../../project/store.ts";
import { editState } from "../../project/editState.ts";
import { Hint } from "../../ui/Hint.tsx";
import { rootShown, useDrawPlan, type StagePass } from "./drawPlan.ts";
import { frameNode, frameRequest, type FrameAsk } from "./frame.ts";
import { clickThrough, holdControls, pressThrough } from "./clickThrough.ts";
import { leaveLiveGroup, useLiveGroup } from "./liveGroup.ts";
import { leaveGroup, useGroupScene } from "./groupEdit.ts";
import { liveCamera, lookedAt, sameCamera } from "./camera.ts";
import { ScreenChild } from "./node2d/Node2DView.tsx";
import { nudge } from "./nudge.ts";
import {
  centerOn,
  fitRect,
  gridStep,
  lookOf,
  openingView,
  screenFrame,
  drawnRect,
  VIEW_STEPS,
  viewOf,
  type Rect,
  type Size,
  coord,
} from "./viewMath.ts";
import { rememberLook, savedLook, sceneViewKey, useOverlay } from "./sceneViews.ts";
import { PickedBox } from "./PickedBox.tsx";
import { screenSpot, type ScreenSpot } from "./viewMode.ts";
import { SnapLines } from "./SnapLines.tsx";
import { SceneFonts } from "./SceneFonts.tsx";
import { ViewZoom } from "./viewZoom.ts";
import { appSurface } from "../shell/surfaces.ts";
import { useZoomTarget } from "../shell/zoomTargets.ts";
import { useCanvasPinch, useCanvasView, useView } from "@sprocket/ui/hooks/use-canvas-view";
import { isSelectAll } from "@sprocket/ui/lib/row-list";
import { selectAllNodes } from "./nodeSelection.ts";
import { sceneDrags } from "./sceneDrags.ts";

let lastFramed: FrameAsk | null = null;
let lastSpot: ScreenSpot | null = null;

const editable = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || !!t.closest("input, textarea, select"));

function useSpaceHeld() {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !e.repeat && !editable(e.target)) setHeld(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") setHeld(false);
    };
    const blur = () => setHeld(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);
  return held;
}

const snap = (n: number) => {
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  return Math.round(n * dpr) / dpr;
};

/** A 2D scene on an endless board, like Unity's Scene view: pan, zoom, and the screen's frame. */
export function Whiteboard({ scene, selectedId }: { scene: Scene; selectedId: string }) {
  const project = useStudio((s) => s.project);
  const tree = useStudio((state) => {
    const s = editState(state);
    return s.running && s.playingScene === scene.id ? s.playingTree : null;
  });
  const root = expandTree(project, tree ?? scene.root).root;
  const settings = settingsOf(PROJECT_SETTINGS, project.settings);
  const screen: Size = {
    w: Math.max(1, Number(settings.width)),
    h: Math.max(1, Number(settings.height)),
  };
  const camera = useStudio((s) => liveCamera(editState(s), root, false), sameCamera);
  const showFrame = useOverlay("frame");
  const cameraOverlay = useOverlay("camera");
  const frame = screenFrame(screen, camera && { ...camera, ...lookedAt(camera) });
  const background = String(
    { ...settings, ...settingsOf(SCENE_SETTINGS["2d"], scene.settings) }.background,
  );
  const shown = rootShown(root);
  const plan = useDrawPlan(shown, selectedId);

  const board = useRef<HTMLDivElement>(null);
  const layers = useRef<HTMLDivElement>(null);
  const dots = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  // Panning moves the layers without a render; only a new zoom draws the scene again.
  const view = useCanvasView(null, {
    min: VIEW_STEPS[0],
    max: VIEW_STEPS.at(-1),
    steps: VIEW_STEPS,
  });
  const zoom = useView(view, (v) => v.zoom);
  const [opened, setOpened] = useState(false);
  const workspace = useStudio((s) => s.workspace);
  const viewKey = sceneViewKey(workspace, scene.id);
  const [hand, setHand] = useState(false);
  const space = useSpaceHeld();
  const ask = frameRequest.useValue();
  const pinch = useCanvasPinch(view, sceneDrags.cancel);
  const emptyPress = useRef(false);
  useGroupScene(scene.id, board, opened);
  const using = useLiveGroup();
  // The game's keys only reach its surfaces.
  useEffect(() => {
    if (!using) return;
    board.current?.focus({ preventScroll: true });
    return appSurface(board.current);
  }, [using]);

  useLayoutEffect(() => {
    const el = board.current!;
    const place = () => {
      const { x, y } = view.get();
      // Whole device pixels, so text inside isn't drawn between pixels.
      layers.current!.style.transform = `translate(${snap(x)}px, ${snap(y)}px)`;
      dots.current!.style.setProperty("--x", `${x}px`);
      dots.current!.style.setProperty("--y", `${y}px`);
    };
    const stop = view.subscribe(place);
    const detach = view.attach(el);
    place();
    // A hidden panel measures 0 × 0 and keeps its last size.
    const observer = new ResizeObserver(() => {
      if (el.clientWidth && el.clientHeight) setSize({ w: el.clientWidth, h: el.clientHeight });
    });
    observer.observe(el);
    return () => {
      stop();
      detach();
      observer.disconnect();
    };
  }, [view]);

  // Each scene keeps where it was looked at, as the point in the middle so a different panel size still fits.
  useEffect(() => {
    if (!opened) return;
    const remember = () => {
      const { clientWidth: w, clientHeight: h } = board.current!;
      if (w && h) rememberLook(viewKey, lookOf(view.get(), { w, h }));
    };
    remember();
    return view.subscribe(remember);
  }, [view, viewKey, opened]);

  const fitAll = () => {
    const el = board.current;
    if (!el) return null;
    const content = drawnRect(
      el.querySelectorAll("[data-world] [data-node] *"),
      view.get(),
      el.getBoundingClientRect(),
    );
    return openingView({ prefab: isPrefab(project, scene), content, frame, panel: size });
  };

  // The view that draws the frame right over the published screen it replaces.
  const spot = screenSpot.useValue();
  const overScreen = () => {
    const el = board.current;
    if (!spot || spot === lastSpot || !el?.clientWidth) return null;
    lastSpot = spot;
    const from = el.getBoundingClientRect();
    const zoom = (spot.scale * screen.w) / frame.w;
    return {
      zoom,
      x: spot.x - from.left - (frame.x + frame.w / 2) * zoom,
      y: spot.y - from.top - (frame.y + frame.h / 2) * zoom,
    };
  };
  const continueFromScreen = useEffectEvent(() => {
    const next = opened && overScreen();
    if (!next) return;
    view.setViewport(next);
    // A node picked in the tree can be outside the screen.
    const later = requestAnimationFrame(() => {
      const el = board.current;
      const node = selectedId && el?.querySelector(`[data-node="${CSS.escape(selectedId)}"]`);
      if (!el || !node) return;
      const at = drawnRect(
        [node, ...node.querySelectorAll("*")],
        view.get(),
        el.getBoundingClientRect(),
      );
      const { x, y, zoom } = view.get();
      const off =
        at &&
        ((at.x + at.w) * zoom + x < 0 ||
          (at.y + at.h) * zoom + y < 0 ||
          at.x * zoom + x > el.clientWidth ||
          at.y * zoom + y > el.clientHeight);
      if (off) frameNode(selectedId);
    });
    return () => cancelAnimationFrame(later);
  });
  useLayoutEffect(() => continueFromScreen(), [spot, opened]);

  // A scene opens where it was last looked at, or centered: measured once it has drawn, before it shows.
  const openView = useEffectEvent(() => {
    if (opened || !size.w || !size.h) return;
    const saved = savedLook(viewKey);
    const next = overScreen() ?? (saved ? viewOf(saved, size) : fitAll());
    if (!next) return;
    view.setViewport(next);
    setOpened(true);
  });
  // oxlint-disable-next-line react/set-state-in-effect -- it needs the size the board has once drawn
  useLayoutEffect(() => openView(), [opened, size, viewKey]);

  // Frame Selected (F) centers on the node, fitting it in.
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- retries each render until the asked-for node has drawn
  useLayoutEffect(() => {
    const el = board.current;
    if (!el?.clientWidth || !opened || !ask || ask === lastFramed) return;
    if (performance.now() - ask.at > 2000) return;
    const wrappers = [...el.querySelectorAll(`[data-node="${CSS.escape(ask.id)}"]`)];
    if (!wrappers.length) return;
    lastFramed = ask;
    const origin = el.getBoundingClientRect();
    const rect = drawnRect(
      wrappers.flatMap((w) => [w, ...w.querySelectorAll("*")]),
      view.get(),
      origin,
    );
    if (rect) return void view.setViewport(fitRect(rect, size, 2));
    const at = wrappers[0]!.getBoundingClientRect();
    view.setViewport(centerOn(view.toCanvas(at.left, at.top), size, view.get().zoom));
  });

  const actualSize = () => view.zoomTo(1);
  useZoomTarget(board, { zoom: view.step, reset: actualSize });
  const fit = () => {
    const next = fitAll();
    if (next) view.setViewport(next);
  };

  // An image dropped on an empty spot becomes a Sprite there, as in Godot.
  const dropAt = (e: React.DragEvent) => {
    const at = view.toCanvas(e.clientX, e.clientY);
    const origin =
      root && isA(root.type, "Node2D")
        ? { x: Number(root.props.x) || 0, y: Number(root.props.y) || 0 }
        : { x: 0, y: 0 };
    return { x: coord(at.x - origin.x, e.altKey), y: coord(at.y - origin.y, e.altKey) };
  };

  const snapStep = useSetting("scene.snapStep");
  const snapGrid = useSetting("scene.snapGrid");
  const step = gridStep(zoom, snapGrid ? snapStep : undefined) * zoom;
  const showGrid = useSetting("scene.showGrid");
  const place = (r: Rect): React.CSSProperties => ({
    left: r.x * zoom,
    top: r.y * zoom,
    width: r.w * zoom,
    height: r.h * zoom,
  });
  const worldStyle: React.CSSProperties = {
    transform: `scale(${zoom})`,
    ...(settings.smoothing === false && { imageRendering: "pixelated" }),
  };
  const drawPass = (pass: StagePass | undefined, layer: "world" | "screen") =>
    shown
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
  const grabbing = hand || (space && !using);

  return (
    <div className="relative size-full overflow-hidden">
      <ContextMenu>
        <ContextMenuTrigger
          render={
            <div
              ref={board}
              data-stage
              data-board={scene.id}
              tabIndex={-1}
              className={cn(
                "absolute inset-0 touch-none overflow-hidden bg-background outline-none data-panning:cursor-grabbing!",
                grabbing && "cursor-grab",
              )}
              style={{ visibility: opened ? undefined : "hidden" }}
              {...pinch.handlers}
              onPointerDownCapture={(e) => {
                emptyPress.current = false;
                if (pinch.press(e)) return;
                if (e.button !== 1 && !(e.button === 0 && grabbing))
                  return pressThrough(e, selectedId);
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.focus({ preventScroll: true });
                view.pointerdown(e.nativeEvent);
              }}
              onMouseDownCapture={holdControls}
              onClickCapture={clickThrough}
              onDoubleClickCapture={clickThrough}
              onPointerDown={(e) => {
                if (e.button !== 0 || (e.target as Element).closest("[data-node]")) return;
                e.currentTarget.focus({ preventScroll: true });
                emptyPress.current = true;
                view.pointerdown(e.nativeEvent);
              }}
              onClick={(e) => {
                // A drag that began on a node can end here, and one that panned doesn't click.
                if (!emptyPress.current || using || e.shiftKey) return;
                emptyPress.current = false;
                if (!leaveGroup(true)) store.deselect();
              }}
              onKeyDownCapture={(e) => {
                if (!using || e.key !== "Escape") return;
                e.preventDefault();
                e.stopPropagation();
                leaveLiveGroup();
              }}
              onKeyDown={(e) => {
                if (using) return;
                if (editable(e.target)) return;
                if (isSelectAll(e)) {
                  e.preventDefault();
                  if (scene.root && !tree) selectAllNodes(scene.root);
                  return;
                }
                if (e.metaKey || e.ctrlKey || e.altKey) return;
                const key = e.key.toLowerCase();
                if (e.key === "Escape") {
                  if (!leaveGroup()) store.deselect();
                  e.preventDefault();
                } else if (key === "f" && selectedId) {
                  e.preventDefault();
                  frameNode(selectedId);
                } else if (key === "h") {
                  e.preventDefault();
                  setHand((on) => !on);
                } else if (e.key === " ") e.preventDefault();
                else if (selectedId) nudge(e, selectedId);
              }}
              onDragOver={(e) => {
                if (e.defaultPrevented || !hasAssetDrag(e)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "copy";
              }}
              onDrop={(e) => {
                if (e.defaultPrevented || !root) return;
                if (store.dropSprites(root.id, droppedAssetIds(e), dropAt(e))) e.preventDefault();
              }}
            />
          }
        >
          <SceneFonts />
          <div
            ref={dots}
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={
              showGrid
                ? {
                    backgroundImage:
                      "radial-gradient(circle, color-mix(in oklab, var(--fg) 22%, transparent) 1px, transparent 1.5px)",
                    backgroundSize: `${step}px ${step}px`,
                    backgroundPosition: `calc(var(--x) - ${step / 2}px) calc(var(--y) - ${step / 2}px)`,
                  }
                : undefined
            }
          />
          <div ref={layers} className="absolute top-0 left-0 size-0">
            <div className="absolute" style={{ ...place(frame), background }} />
            <ViewZoom value={zoom}>
              <div
                data-world
                className="absolute top-0 left-0 size-0 origin-top-left"
                style={worldStyle}
              >
                {plan.world.flatMap((pass) => drawPass(pass, "world"))}
              </div>
            </ViewZoom>
            {/* Controls at the top stay on the screen, so they draw inside the frame. */}
            <div className="absolute top-0 left-0 size-0 origin-top-left" style={worldStyle}>
              <div
                className="pointer-events-none absolute origin-top-left"
                style={{
                  left: frame.x,
                  top: frame.y,
                  width: screen.w,
                  height: screen.h,
                  transform: `scale(${frame.w / screen.w})`,
                }}
              >
                <ViewZoom value={(zoom * frame.w) / screen.w}>
                  {drawPass(undefined, "screen")}
                </ViewZoom>
              </div>
            </div>
            {plan.handles && (
              <ViewZoom value={zoom}>
                <div className="absolute top-0 left-0 size-0 origin-top-left" style={worldStyle}>
                  {drawPass(plan.handles, "world")}
                </div>
              </ViewZoom>
            )}
            {/* With a camera, the camera overlay already shows the view. */}
            {showFrame && !(camera && cameraOverlay) && (
              <div
                aria-hidden
                className="pointer-events-none absolute border border-dashed border-muted-fg/70"
                style={place(frame)}
              >
                <span className="absolute bottom-full left-0 mb-0.5 text-2xs whitespace-nowrap text-muted-fg">
                  {camera ? "Camera" : "Screen"} {screen.w} × {screen.h}
                </span>
              </div>
            )}
          </div>
          <PickedBox board={board} layers={layers} />
          <SnapLines board={scene.id} />
        </ContextMenuTrigger>
        <ContextMenuContent className="min-w-48">
          <ContextMenuItem
            disabledWhy={!selectedId ? "Select a node first" : undefined}
            onClick={() => frameNode(selectedId)}
          >
            Frame Selected
            <ContextMenuShortcut>F</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem onClick={fit}>Zoom to Fit</ContextMenuItem>
          <ContextMenuItem onClick={actualSize}>Actual Size</ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      <ZoomControls
        view={view}
        onFit={fit}
        className="absolute right-2 bottom-2 rounded-md bg-popover p-0.5 shadow-md ring-1 ring-fg/10"
      >
        <Hint label="Hand Tool (H)">
          <Toggle
            size="sm"
            pressed={hand}
            onPressedChange={setHand}
            aria-label="Hand Tool"
            className="h-6 min-w-6 px-1"
          >
            <RiHand />
          </Toggle>
        </Hint>
        <ToolbarSeparator className="mx-0.5" />
      </ZoomControls>
    </div>
  );
}

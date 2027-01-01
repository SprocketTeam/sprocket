import { RiAspectRatioLine, RiExpandDiagonalLine, RiFullscreenExitLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@sprocket/ui/chrome/breadcrumb";
import type { IDockviewPanelProps } from "dockview-react";
import { Activity, useEffect, useRef, useState, type ReactNode } from "react";
import {
  allNodes,
  findScene,
  sceneKind,
  type Project,
  type SceneNode,
  showsSubscenes,
} from "../../project/model.ts";
import { startSubscene, subsceneIds } from "../../project/instances.ts";
import { editedScene, useStudio } from "../../project/store.ts";
import { useAltHeld } from "../../ui/altHeld.ts";
import { previewTitle, runsLive } from "../../project/appProject.ts";
import { PickNodeLayer } from "../scene/PickNodeLayer.tsx";
import { nodeUnder } from "../scene/clickThrough.ts";
import { ScreenPicker } from "../scene/ScreenPicker.tsx";
import { pickingNode, showPicked } from "../scene/pickNode.ts";
import { pageBackground, useShownScene } from "../scene/gameScene.ts";
import { DevicePicker } from "../scene/DevicePicker.tsx";
import { useDeviceFit } from "../scene/deviceFit.ts";
import { QuestionDialog } from "../scene/QuestionDialog.tsx";
import { ScreenView } from "../scene/screen/ScreenView.tsx";
import { appSurface } from "../shell/surfaces.ts";
import { usePanelShown } from "../shell/panelShown.ts";
import { useSetting } from "../../settings.ts";
import { PerfMeter } from "../scene/PerfMeter.tsx";
import { Boundary } from "../../ui/Boundary.tsx";
import { RunIssueBanner } from "../scene/RunIssueBanner.tsx";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { CommandMenuItem } from "../../ui/CommandMenuItem.tsx";
import { FpsToggle, PickNodeToggle, ViewToolbar, VolumeControl } from "../scene/ViewToolbar.tsx";
import { stepFrom, type Zoom } from "../scene/wheelZoom.ts";
import { useZoomTarget } from "../shell/zoomTargets.ts";

/** Game (App in an app): the screen as the player sees it. It plays while running and only shows otherwise; Scene edits (ADR 0027). */
export function PreviewPanel({
  api,
  lead,
  picks = false,
}: Partial<IDockviewPanelProps> & {
  lead?: ReactNode;
  /** In the one view, a click picks a node while nothing runs. */
  picks?: boolean;
}) {
  const playing = useShownScene();
  const edited = useStudio((s) => (picks && !s.running ? editedScene(s) : undefined));
  const scene = edited ?? playing;
  const root = scene?.root ?? null;
  const running = useStudio((s) => s.running);
  const runnerOpen = useStudio((s) => s.runnerOpen);
  // Behind another tab or under the fullscreen runner, the game stops drawing here.
  const tabShown = usePanelShown(api);
  const showFps = useSetting("run.showFps");
  const shown = tabShown && !runnerOpen;
  const game = sceneKind(scene) === "2d";
  const title = useStudio((s) => previewTitle(s.project));
  // An app is always running, so the running ring would never go away.
  const ring = useStudio((s) => s.running && !runsLive(s.project));
  const gameProject = useStudio((s) => s.project.type === "game");
  const subscene = useStudio((s) =>
    s.running && s.playingTree ? showing(s.playingTree) : startOf(s.project, scene?.root ?? null),
  );
  const [zooms, setZooms] = useState<Record<string, Zoom>>({});
  const [fits, setFits] = useState({ fit: 1, fill: 1 });
  const zoom = (scene && zooms[scene.id]) || "fit";
  const scale = typeof zoom === "number" ? zoom : fits[zoom];
  const setZoom = (z: Zoom) => scene && setZooms((all) => ({ ...all, [scene.id]: z }));
  const page = useRef<HTMLDivElement>(null);
  const { size, style: deviceStyle } = useDeviceFit(page, !game && shown);
  const picksOnClick = picks && !running;
  // A running app takes its own clicks, so Option picks there. A game can use the key itself.
  const alt = useAltHeld() && picks && ring === false && running;
  const picking = pickingNode.useValue() || alt;
  // Hiding this view ends picking.
  useEffect(() => {
    if (shown) return () => pickingNode.set(false);
  }, [shown]);
  // A page zooms in its Page Editor; here it shows at the size it runs at.
  useZoomTarget(page, {
    zoom: (dir) => game && setZoom(stepFrom(scale, dir)),
    reset: () => game && setZoom("fit"),
  });
  // A crash in the learner's app clears once they change the project.
  const app = (
    <Activity mode={shown ? "visible" : "hidden"}>
      <Boundary name={title} noun={title.toLowerCase()} crashId="preview:app" resetKeys={[root]}>
        {/* contain: a running Dialog's fixed backdrop covers this view, not the whole studio. */}
        <div data-published className="size-full [contain:layout]">
          <ContextMenu>
            <ContextMenuTrigger
              disabled={running}
              render={
                <div
                  ref={page}
                  className={cn(
                    "size-full bg-(--dv-activegroup-visiblepanel-tab-background-color)",
                    game ? "overflow-hidden" : "overflow-auto",
                    size && "p-4",
                  )}
                />
              }
            >
              <div
                ref={appSurface}
                onClickCapture={(e) => {
                  const hit =
                    picksOnClick && page.current && nodeUnder(page.current, e.clientX, e.clientY);
                  if (!hit) return;
                  e.preventDefault();
                  e.stopPropagation();
                  showPicked(hit.id);
                }}
                tabIndex={-1}
                className={cn(
                  "cursor-default outline-none",
                  // Sprites with a Collider let the pointer through while playing.
                  (picking || picksOnClick) && "[&_[data-pick]]:pointer-events-auto!",
                  !running && "select-none",
                  game
                    ? "size-full"
                    : "flex flex-col *:flex-auto bg-white scheme-light text-[15px] text-zinc-900",
                  !game &&
                    (size
                      ? "mx-auto overflow-auto rounded-xl shadow-lg [contain:layout]"
                      : "min-h-full"),
                  ring && !game && "ring-2 ring-success/60 ring-inset",
                )}
                style={
                  game
                    ? undefined
                    : {
                        background: pageBackground(scene),
                        ...deviceStyle,
                      }
                }
              >
                {scene && (
                  <ScreenView
                    scene={scene}
                    screen={{ report: !runnerOpen, ring: running }}
                    zoom={zoom === "fit" ? undefined : zoom}
                    onZoom={setZoom}
                    onFit={setFits}
                  />
                )}
                {!runnerOpen && <QuestionDialog />}
              </div>
            </ContextMenuTrigger>
            <ContextMenuContent className="min-w-52">
              <CommandMenuItem id="run" />
              <CommandMenuItem id="fullscreen" />
              <CommandMenuItem id="scene.pickNode" />
              {game && (
                <>
                  <ContextMenuSeparator />
                  <ContextMenuItem onClick={() => setZoom("fit")}>
                    <RiFullscreenExitLine /> Zoom to Fit
                  </ContextMenuItem>
                  <ContextMenuItem onClick={() => setZoom("fill")}>
                    <RiExpandDiagonalLine /> Zoom to Fill
                  </ContextMenuItem>
                  <ContextMenuItem onClick={() => setZoom(1)}>
                    <RiAspectRatioLine /> Actual Size
                  </ContextMenuItem>
                </>
              )}
            </ContextMenuContent>
          </ContextMenu>
        </div>
      </Boundary>
    </Activity>
  );
  return (
    <div className="flex size-full flex-col">
      <ViewToolbar
        label={title}
        start={
          <>
            {lead}
            {edited && <ScreenPicker />}
            {scene && !edited && (
              <Breadcrumb className="min-w-0 px-1">
                <BreadcrumbList className="flex-nowrap gap-1 truncate">
                  <BreadcrumbItem>{scene.name}</BreadcrumbItem>
                  {subscene && (
                    <>
                      <BreadcrumbSeparator />
                      <BreadcrumbItem>
                        <BreadcrumbPage>{subscene}</BreadcrumbPage>
                      </BreadcrumbItem>
                    </>
                  )}
                </BreadcrumbList>
              </Breadcrumb>
            )}
          </>
        }
        tools={
          <>
            {scene?.root && <PickNodeToggle />}
            {game && <FpsToggle />}
            {gameProject && <VolumeControl />}
            {scene && !game && <DevicePicker />}
          </>
        }
        zoom={game ? zoom : undefined}
        scale={scale}
        onZoom={setZoom}
        game={game}
      />
      <div className="relative min-h-0 flex-1">
        <RunIssueBanner />
        {showFps && running && game && shown && <PerfMeter />}
        {app}
        {picking && shown && <PickNodeLayer stage={page} />}
      </div>
    </div>
  );
}

// The subscene the running scene's Subscenes node shows: it holds that subscene, by name.
const showing = (tree: SceneNode) =>
  allNodes(tree).find((n) => showsSubscenes(n.type))?.children[0]?.name ?? "";

function startOf(project: Project, root: SceneNode | null) {
  const levels = allNodes(root).find((n) => showsSubscenes(n.type));
  if (!levels) return "";
  return (
    findScene(project, subsceneIds(project, levels)[startSubscene(project, levels)] ?? "")?.name ??
    ""
  );
}

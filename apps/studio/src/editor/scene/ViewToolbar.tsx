import { ValueInput } from "@sprocket/ui/value-input";
import {
  RiDashboard3Line,
  RiEyeLine,
  RiCrosshair2Line,
  RiHtml5Line,
  RiPulseLine,
  RiVolumeMuteFill,
  RiVolumeUpLine,
  RiSearchLine,
  RiZoomInLine,
  RiZoomOutLine,
} from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@sprocket/ui/chrome/popover";
import { Toggle } from "@sprocket/ui/chrome/toggle";
import { Toolbar, ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import type { ReactNode } from "react";
import { formatBus, projectBuses } from "../../project/buses.ts";
import { viewKind } from "../../project/liveChanges.ts";
import { store, useStudio } from "../../project/store.ts";
import { setSetting, useSetting } from "../../settings.ts";
import { Hint } from "../../ui/Hint.tsx";
import { pickingNode, togglePickNode } from "./pickNode.ts";
import {
  type AnchorPoints,
  setAnchorPoints,
  setOverlay,
  showMenuOpen,
  useAnchorPoints,
  useOverlay,
} from "./sceneViews.ts";
import { showHidden } from "./viewZoom.ts";
import { clampZoom, MAX_ZOOM, MIN_ZOOM, stepFrom, type Zoom } from "./wheelZoom.ts";

export function ViewToolbar({
  label = "Game",
  start,
  tools,
  zoom,
  scale = 1,
  onZoom,
  game,
  html,
}: {
  label?: string;
  start?: ReactNode;
  tools?: ReactNode;
  zoom?: Zoom;
  /** What the zoom works out to now, for the label and the steps. */
  scale?: number;
  onZoom?: (zoom: Zoom) => void;
  game: boolean;
  html?: { shown: boolean; onChange: (shown: boolean) => void };
}) {
  return (
    <Toolbar
      aria-label={label}
      className="@container/toolbar h-7.75 shrink-0 border-b bg-background px-1.5"
    >
      <div className="flex min-w-0 flex-1 items-center">{start}</div>
      {tools}
      {zoom !== undefined && onZoom && (
        <ZoomControl zoom={zoom} scale={scale} onZoom={onZoom} game={game} />
      )}
      {html && (
        <Hint label="Show the HTML this page makes">
          <Toggle
            size="sm"
            pressed={html.shown}
            onPressedChange={html.onChange}
            aria-label="Show the HTML this page makes"
            className="size-6 min-w-6 px-0"
          >
            <RiHtml5Line />
          </Toggle>
        </Hint>
      )}
    </Toolbar>
  );
}

/** Mutes the project's Master bus, the one every sound ends up in; the Mixer has the volumes. */
export function VolumeControl() {
  const settings = useStudio((st) => st.project.settings);
  const buses = projectBuses(settings);
  const muted = buses[0]!.mute;
  return (
    <Hint label={muted ? "Unmute Master" : "Mute Master"}>
      <Toggle
        size="sm"
        pressed={muted}
        onPressedChange={(mute) =>
          store.setProjectSetting(
            "buses",
            buses.map((b, i) => formatBus(i === 0 ? { ...b, mute } : b)),
          )
        }
        aria-label="Mute Master"
        className="h-6 min-w-6 px-1 aria-pressed:bg-mute aria-pressed:text-mute-fg aria-pressed:hover:bg-mute/90"
      >
        {muted ? <RiVolumeMuteFill /> : <RiVolumeUpLine />}
      </Toggle>
    </Hint>
  );
}

/** Picks what the Scene view draws over the nodes. */
export function ShowMenu() {
  const grid = useSetting("scene.showGrid");
  const hidden = showHidden.useValue();
  const opaqueHidden = useSetting("scene.opaqueHidden");
  const gizmos = useOverlay("gizmos");
  const arrows = useSetting("scene.moveArrows");
  const snapGrid = useSetting("scene.snapGrid");
  const snapNodes = useSetting("scene.snapNodes");
  const camera = useOverlay("camera");
  const colliders = useOverlay("colliders");
  const frame = useOverlay("frame");
  const focus = useOverlay("focus");
  const anchors = useAnchorPoints();
  const open = showMenuOpen.useValue();
  return (
    <DropdownMenu open={open} onOpenChange={(next) => showMenuOpen.set(next)}>
      <Hint label="Show Tools Menu">
        <DropdownMenuTrigger
          render={
            <ToolbarButton
              variant="ghost"
              size="icon-sm"
              aria-label="Show Tools Menu"
              className="aria-expanded:bg-accent"
            />
          }
        >
          {hidden ? <RiEyeLine /> : <RiEyeLine className="text-muted-fg" />}
          {/* Show */}
          {/* <RiArrowDownSLine data-icon="inline-end" className="text-muted-fg" /> */}
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuGroup>
          <DropdownMenuCheckboxItem
            checked={grid}
            onCheckedChange={(on) => setSetting("scene.showGrid", on)}
          >
            Grid
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem checked={hidden} onCheckedChange={showHidden.set}>
            Hidden Nodes
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={opaqueHidden}
            onCheckedChange={(on) => setSetting("scene.opaqueHidden", on)}
          >
            Opaque Hidden Nodes
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Snapping</DropdownMenuLabel>
          <DropdownMenuCheckboxItem
            checked={snapGrid}
            onCheckedChange={(on) => setSetting("scene.snapGrid", on)}
          >
            Snap to Grid
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={snapNodes}
            onCheckedChange={(on) => setSetting("scene.snapNodes", on)}
          >
            Snap to Nodes
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Overlays</DropdownMenuLabel>
          <DropdownMenuCheckboxItem
            checked={gizmos}
            onCheckedChange={(on) => setOverlay("gizmos", on)}
          >
            Transform Handles
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={arrows}
            onCheckedChange={(on) => setSetting("scene.moveArrows", on)}
          >
            Move Arrows
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={camera}
            onCheckedChange={(on) => setOverlay("camera", on)}
          >
            Camera View and Limits
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={colliders}
            onCheckedChange={(on) => setOverlay("colliders", on)}
          >
            Collider Shapes
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={frame}
            onCheckedChange={(on) => setOverlay("frame", on)}
          >
            Screen Frame
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={focus}
            onCheckedChange={(on) => setOverlay("focus", on)}
          >
            Focus Outline
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Anchor Points</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={anchors}
            onValueChange={(v) => setAnchorPoints(v as AnchorPoints)}
          >
            <DropdownMenuRadioItem value="selected" closeOnSelect={false}>
              Selected Node
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="all" closeOnSelect={false}>
              All Nodes
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="off" closeOnSelect={false}>
              None
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Whether the scene being edited shows what the running scripts change. */
export function LiveChangesToggle() {
  const running = useStudio((s) => s.running);
  const on = useStudio((s) => s.liveChanges[viewKind(s.project)]);
  if (!running) return null;
  return (
    <Hint label={on ? "Hide Live Changes" : "Show Live Changes"}>
      <Toggle
        size="sm"
        pressed={on}
        onPressedChange={(next) => store.setLiveChanges(next)}
        aria-label="Live Changes"
        className="h-6 min-w-6 px-1"
      >
        <RiPulseLine />
      </Toggle>
    </Hint>
  );
}

/** Picks a node from the game with a click, and shows it in the Scene view. */
export function PickNodeToggle() {
  const picking = pickingNode.useValue();
  return (
    <Hint label={picking ? "Stop Picking (Esc)" : "Pick Node"}>
      <Toggle
        size="sm"
        pressed={picking}
        onPressedChange={togglePickNode}
        aria-label="Pick Node"
        className="h-6 min-w-6 px-1 aria-pressed:text-info"
      >
        <RiCrosshair2Line />
      </Toggle>
    </Hint>
  );
}

export function FpsToggle() {
  const shown = useSetting("run.showFps");
  return (
    <Hint label="Show FPS">
      <Toggle
        size="sm"
        pressed={shown}
        onPressedChange={(on) => setSetting("run.showFps", on)}
        aria-label="Show FPS"
        className="h-6 min-w-6 px-1"
      >
        <RiDashboard3Line />
      </Toggle>
    </Hint>
  );
}

const PERCENTS = [50, 100, 200, 400];

const zoomLabel = (zoom: Zoom) =>
  zoom === "fit" ? "Fit" : zoom === "fill" ? "Fill" : `${Math.round(zoom * 100)}%`;

// "fi" and "Fit" both mean Fit, "150" means 150%, "2x" means 200%.
function parseZoom(text: string, game: boolean): Zoom | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  if (t.length > 1 && "fit".startsWith(t)) return "fit";
  if (game && t.length > 2 && "fill".startsWith(t)) return "fill";
  const m = /^(\d+(?:\.\d+)?|\.\d+)\s*(%|x)?$/.exec(t);
  if (!m) return null;
  const n = Number(m[1]);
  if (!(n > 0)) return null;
  return clampZoom(m[2] === "x" ? n : n / 100);
}

interface ZoomProps {
  zoom: Zoom;
  scale: number;
  onZoom: (zoom: Zoom) => void;
  game: boolean;
}

/** The zoom box, or in a narrow toolbar a button that opens it. */
function ZoomControl(props: ZoomProps) {
  return (
    <>
      <ZoomInput {...props} inToolbar className="hidden w-16 @md/toolbar:flex" />
      <Popover>
        <Hint label="Zoom">
          <PopoverTrigger
            render={
              <ToolbarButton
                variant="ghost"
                size="icon-sm"
                aria-label="Zoom"
                className="aria-expanded:bg-accent @md/toolbar:hidden"
              />
            }
          >
            <RiSearchLine />
          </PopoverTrigger>
        </Hint>
        <PopoverContent align="end" className="w-auto p-1.5">
          <ZoomInput {...props} className="w-24" />
        </PopoverContent>
      </Popover>
    </>
  );
}

function ZoomInput({
  zoom,
  scale,
  onZoom,
  game,
  inToolbar,
  className,
}: ZoomProps & { inToolbar?: boolean; className: string }) {
  const step = (dir: 1 | -1) => onZoom(stepFrom(scale, dir));
  const presets = ["Fit", ...(game ? ["Fill"] : []), ...PERCENTS.map((p) => `${p}%`)];
  return (
    <ValueInput
      aria-label="Zoom"
      value={typeof zoom === "number" ? zoomLabel(scale) : zoomLabel(zoom)}
      options={presets}
      accepts={(t) => parseZoom(t, game) !== null}
      onCommit={(t) => {
        const next = parseZoom(t, game);
        if (next !== null) onZoom(next);
      }}
      onStep={step}
      size="sm"
      inToolbar={inToolbar}
      className={className}
      inputClassName="text-center tabular-nums"
      header={
        <>
          <Button
            variant="ghost"
            size="xs"
            className="flex-1"
            disabledWhy={scale >= MAX_ZOOM ? "This is as close as it goes" : undefined}
            onClick={() => step(1)}
          >
            <RiZoomInLine />
            Zoom In
          </Button>
          <Button
            variant="ghost"
            size="xs"
            className="flex-1"
            disabledWhy={scale <= MIN_ZOOM ? "This is as far as it goes" : undefined}
            onClick={() => step(-1)}
          >
            <RiZoomOutLine />
            Zoom Out
          </Button>
        </>
      }
    />
  );
}

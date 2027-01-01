import { RiFullscreenExitLine, RiRestartLine, RiTerminalBoxLine } from "@remixicon/react";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import { useCanvasDrags } from "@sprocket/ui/hooks/use-canvas-drags";
import type { Handle } from "@sprocket/ui/lib/canvas-box";
import { useEffect, useRef, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { Tabs, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { store, useStudio } from "../../project/store.ts";
import { runsLive } from "../../project/appProject.ts";
import { sceneKind } from "../../project/model.ts";
import { RunButton } from "../shell/RunButton.tsx";
import { useSetting } from "../../settings.ts";
import { DEVICE_NAMES, DEVICES, type Device, type Size } from "./devices.ts";
import { PerfMeter } from "./PerfMeter.tsx";
import { Boundary } from "../../ui/Boundary.tsx";
import { pageBackground, useShownScene } from "./gameScene.ts";
import { QuestionDialog } from "./QuestionDialog.tsx";
import { ScreenView } from "./screen/ScreenView.tsx";
import { run, stop } from "./runner.ts";
import { appSurface, focusApp } from "../shell/surfaces.ts";
import { isDesktop, windowFullscreen } from "../../desktop/platform.ts";

const MIN_SIZE: Size = { width: 280, height: 240 };
const HANDLE = 16;
const STEP = 10;

const clamp = (n: number, min: number, max: number) => Math.round(Math.max(min, Math.min(n, max)));

export function FullscreenRunner() {
  const scene = useShownScene();
  const root = scene?.root ?? null;
  const output = useStudio((s) => s.output);
  const running = useStudio((s) => s.running);
  // An app's Reload already starts it over.
  const app = useStudio((s) => runsLive(s.project));
  const showFps = useSetting("run.showFps");
  const game = sceneKind(scene) === "2d";
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [device, setDevice] = useState<Device>("responsive");
  const [custom, setCustom] = useState<Size>(DEVICES.desktop.size);
  const [room, setRoom] = useState<Size | null>(null);
  const [resizing, setResizing] = useState(false);
  const drags = useCanvasDrags();
  const ref = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);

  const fit = (s: Size): Size =>
    room
      ? {
          width: clamp(s.width, MIN_SIZE.width, Math.max(MIN_SIZE.width, room.width - 2 * HANDLE)),
          height: clamp(s.height, MIN_SIZE.height, Math.max(MIN_SIZE.height, room.height - HANDLE)),
        }
      : s;
  const size = DEVICES[device].size ?? fit(custom);

  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setRoom({ width, height });
    });
    observer.observe(main);
    return () => observer.disconnect();
  }, []);

  const startResize = (e: React.PointerEvent<HTMLElement>, dx: number, dy: number) => {
    if (e.button !== 0) return;
    setResizing(true);
    // The screen stays centered, so a side handle moves both edges at once.
    drags.resize(e, `${dy ? "s" : ""}${dx > 0 ? "e" : dx < 0 ? "w" : ""}` as Handle, {
      box: { x: 0, y: 0, w: size.width, h: size.height },
      pivot: () => ({ x: 0.5, y: 0 }),
      freeShape: true,
      onStep: ({ box }) => setCustom(fit({ width: box.w, height: box.h })),
      onResize: () => {},
      onEnd: ({ canceled }) => {
        setResizing(false);
        if (canceled) setCustom(size);
      },
    });
    e.preventDefault();
  };

  const nudge = (e: React.KeyboardEvent, dx: number, dy: number) => {
    const step = e.shiftKey ? STEP * 5 : STEP;
    const by = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[
      e.key
    ];
    if (!by) return;
    e.preventDefault();
    setCustom(
      fit({
        width: size.width + by[0] * dx * step * 2,
        height: size.height + by[1] * dy * step,
      }),
    );
  };

  const handle = (dx: number, dy: number, label: string) => ({
    role: "separator",
    tabIndex: 0,
    "aria-label": label,
    "aria-orientation": (dy ? "horizontal" : "vertical") as "horizontal" | "vertical",
    "aria-valuenow": dy ? size.height : size.width,
    "aria-valuemin": dy ? MIN_SIZE.height : MIN_SIZE.width,
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => startResize(e, dx, dy),
    onKeyDown: (e: React.KeyboardEvent) => nudge(e, Math.abs(dx), dy),
  });
  const endRef = useRef<HTMLDivElement>(null);

  // In real fullscreen the browser takes Escape itself and `fullscreenchange` closes the runner.
  useShortcut(
    "escape",
    () => {
      if (!document.fullscreenElement) store.setRunnerOpen(false);
    },
    { allowInInput: true },
  );

  useEffect(() => {
    if (!isDesktop()) return;
    const leave = windowFullscreen(() => store.setRunnerOpen(false));
    focusApp();
    return leave;
  }, []);

  useEffect(() => {
    if (isDesktop()) return;
    const element = ref.current;
    // Real fullscreen where the browser allows it; otherwise the overlay alone still fills the window.
    // A leftover exit from a previous mount can arrive late, so only leaving after entering closes the runner.
    let entered = false;
    element?.requestFullscreen?.().then(
      () => (entered = true),
      () => {},
    );
    focusApp();
    const onChange = () => {
      if (entered && !document.fullscreenElement) store.setRunnerOpen(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      if (document.fullscreenElement) void document.exitFullscreen();
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [output, consoleOpen]);

  const restart = () => {
    stop();
    run();
  };

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Running project"
      className="fixed inset-0 z-50 flex flex-col bg-background"
    >
      <div
        role="toolbar"
        aria-label="Run controls"
        className={cn(
          "order-last flex shrink-0 items-center gap-1 border-t px-2 py-2",
          game ? "theme-dark bg-black text-fg" : "bg-card",
          "pb-[max(0.5rem,env(safe-area-inset-bottom))]",
          "sm:order-first sm:border-t-0 sm:border-b sm:px-3",
        )}
      >
        <RunButton size="default" />
        {!app && (
          <Button variant="ghost" onClick={restart} aria-label="Restart">
            <RiRestartLine />
            <span className="max-sm:hidden">Restart</span>
          </Button>
        )}
        <Button
          variant={consoleOpen ? "secondary" : "ghost"}
          onClick={() => setConsoleOpen((open) => !open)}
          aria-pressed={consoleOpen}
          aria-label="Console"
        >
          <RiTerminalBoxLine />
          <span className="max-sm:hidden">Console</span>
          {output.length > 0 && <Badge variant="secondary">{output.length}</Badge>}
        </Button>
        {!game && (
          <>
            <Tabs
              value={device}
              onValueChange={(d) => setDevice(d as Device)}
              className="mx-auto max-sm:hidden"
            >
              <TabsList variant="segmented" aria-label="Screen size">
                {DEVICE_NAMES.map((d) => {
                  const { icon: Icon, label } = DEVICES[d];
                  return (
                    <TabsTrigger key={d} value={d}>
                      <Icon /> {label}
                    </TabsTrigger>
                  );
                })}
              </TabsList>
            </Tabs>
            <span className="truncate px-2 text-sm text-muted-fg tabular-nums max-sm:hidden">
              {size.width} × {size.height}
            </span>
          </>
        )}
        {game && <span className="mx-auto" />}
        <span className="truncate px-2 text-sm text-muted-fg max-sm:hidden">
          {running ? "Running" : "Stopped"}
        </span>
        <Button
          variant="ghost"
          onClick={() => store.setRunnerOpen(false)}
          aria-label="Exit fullscreen"
          className="max-sm:ml-auto"
        >
          <RiFullscreenExitLine />
          <span className="max-sm:hidden">Exit</span>
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 max-sm:flex-col">
        <Boundary name="Fullscreen preview" noun="preview" resetKeys={[root]}>
          {game ? (
            <main
              ref={appSurface}
              tabIndex={-1}
              className="relative min-h-0 flex-1 overflow-hidden bg-black outline-none [contain:layout]"
            >
              {scene && <ScreenView scene={scene} screen={{ report: true }} />}
              <QuestionDialog />
              {showFps && running && <PerfMeter />}
            </main>
          ) : (
            <main
              ref={mainRef}
              className={cn(
                "min-h-0 flex-1 overflow-auto bg-muted/40 sm:p-6",
                resizing && "select-none",
              )}
            >
              <div
                className={cn(
                  "group/screen relative mx-auto h-full [contain:layout] sm:h-(--height) sm:w-(--width)",
                  !resizing &&
                    "motion-safe:transition-[width,height] motion-safe:duration-(--motion-enter) motion-safe:ease-(--motion-ease-out)",
                )}
                style={{ "--width": `${size.width}px`, "--height": `${size.height}px` }}
              >
                <div
                  ref={appSurface}
                  tabIndex={-1}
                  className="flex flex-col *:flex-auto size-full overflow-auto bg-white scheme-light outline-none text-[15px] text-zinc-900 sm:rounded-xl sm:shadow-lg"
                  style={{ background: pageBackground(scene) }}
                >
                  {scene && <ScreenView scene={scene} />}
                  <QuestionDialog />
                </div>
                {device === "responsive" && (
                  <>
                    <div
                      {...handle(-1, 0, "Width")}
                      className={cn(HANDLE_CLASS, "inset-y-0 -left-4 w-4 cursor-scrub")}
                    >
                      <span className="h-8 w-1 rounded-full bg-current" />
                    </div>
                    <div
                      {...handle(1, 0, "Width")}
                      className={cn(HANDLE_CLASS, "inset-y-0 -right-4 w-4 cursor-scrub")}
                    >
                      <span className="h-8 w-1 rounded-full bg-current" />
                    </div>
                    <div
                      {...handle(0, 1, "Height")}
                      className={cn(HANDLE_CLASS, "inset-x-0 -bottom-4 h-4 cursor-ns-resize")}
                    >
                      <span className="h-1 w-8 rounded-full bg-current" />
                    </div>
                    <div
                      {...handle(1, 1, "Size")}
                      className={cn(HANDLE_CLASS, "-right-4 -bottom-4 size-4 cursor-nwse-resize")}
                    />
                  </>
                )}
              </div>
            </main>
          )}
        </Boundary>
        {consoleOpen && (
          <aside
            aria-label="Console"
            className="flex min-h-0 flex-col border-t max-sm:h-1/3 sm:w-80 sm:border-t-0 sm:border-l"
          >
            <div className="overflow-auto p-2 font-mono text-xs">
              {output.length === 0 ? (
                <Empty className="p-3 font-sans">
                  <EmptyDescription>No output yet</EmptyDescription>
                </Empty>
              ) : (
                output.map((line) => (
                  <div
                    key={line.id}
                    className={cn(
                      "whitespace-pre-wrap",
                      line.kind === "error" && "text-destructive",
                      line.kind === "info" && "text-muted-fg italic",
                    )}
                  >
                    {line.text}
                  </div>
                ))
              )}
              <div ref={endRef} />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

const HANDLE_CLASS =
  "absolute flex touch-none items-center justify-center text-muted-fg/50 outline-none transition-colors hover:text-fg focus-visible:text-ring max-sm:hidden";

import {
  GridviewReact,
  LayoutPriority,
  Orientation,
  type GridviewApi,
  type IGridviewPanelProps,
} from "dockview-react";
import { cn } from "@sprocket/ui/lib/utils";
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { BarHandle } from "./bar.ts";
import { resetSplit, sizeAlong } from "./resetSplit.ts";
import { edgeOf, SIZES, type Region, type ShellBar } from "./shellSizes.ts";

/** One of the studio's closable bars: how it starts, and what it tells `createBar`. */
export interface ShellBarState {
  start: { open: boolean; width: number };
  attach: (handle: BarHandle | null) => void;
  resized: (pixels: number) => void;
  dragged: () => void;
  resetSize: () => void;
}

interface ShellProps {
  regions: Record<Region, ReactNode>;
  /** Regions the studio leaves out now, like the activity bar in Zen Mode. */
  hidden: Partial<Record<Region, boolean>>;
  /** Bars that something else opens and closes have none, like the side bar on a phone. */
  bars: Partial<Record<ShellBar, ShellBarState>>;
  /** Space kept beside the activity bar for a side bar that lies over the shell. */
  reserve?: number;
  /** Drawn over every region: the floating windows. */
  children: ReactNode;
}

const Regions = createContext<ShellProps["regions"] | null>(null);

/** A region's content; its bars fit what's in them, and the rest fill the region. */
function RegionView({ api }: IGridviewPanelProps) {
  const id = api.id as Region;
  const content = useContext(Regions)?.[id];
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(api.isVisible);
  useEffect(() => {
    const change = api.onDidVisibilityChange((e) => setShown(e.isVisible));
    return () => change.dispose();
  }, [api]);
  const fits = id === "title" || id === "status";
  useLayoutEffect(() => {
    const el = box.current;
    if (!fits || !el) return;
    const fit = () => {
      const height = el.offsetHeight;
      api.setConstraints({ minimumHeight: height, maximumHeight: height });
      api.setSize({ height });
      el.closest<HTMLElement>(".sp-shell")?.style.setProperty(`--shell-${id}`, `${height}px`);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [api, fits, id]);
  return (
    <div
      ref={box}
      data-region={id}
      inert={!shown}
      className={cn(
        fits ? "w-full" : "relative size-full overflow-hidden",
        id === "sidebar" && "border-r bg-card",
        id === "bottom" && "border-t",
        id === "right" && "border-l",
      )}
    >
      {content}
    </div>
  );
}

const components = { region: RegionView };

/** The studio's window: every bar and the editor area are panels of one dockview grid. */
export function Shell({ regions, hidden, bars, reserve = 0, children }: ShellProps) {
  const root = useRef<HTMLDivElement>(null);
  const [grid, setGrid] = useState<GridviewApi | null>(null);
  const [starts] = useState(bars);

  const attachBars = useEffectEvent((api: GridviewApi) =>
    (["sidebar", "bottom", "right"] as const).map((id) => {
      const bar = bars[id];
      const panel = api.getPanel(id)!;
      if (!bar) {
        panel.api.setVisible(false);
        return () => {};
      }
      const side = edgeOf(id).size;
      bar.attach({
        collapse: () => panel.api.setVisible(false),
        expand: () => panel.api.setVisible(true),
        resize: (size) => panel.api.setSize({ [side]: Number.parseFloat(size) }),
        getSize: () => ({ inPixels: panel.api.isVisible ? panel.api[side] : 0 }),
        isOpen: () => panel.api.isVisible,
      });
      const change = panel.api.onDidVisibilityChange(({ isVisible }) =>
        bar.resized(isVisible ? Math.max(1, panel.api[side]) : 0),
      );
      return () => {
        change.dispose();
        bar.attach(null);
      };
    }),
  );
  const shown = (["sidebar", "bottom", "right"] as const).filter((id) => bars[id]).join();
  // Before paint, and so that a bar something else takes over is let go of first.
  useLayoutEffect(() => {
    if (!grid) return;
    const stops = attachBars(grid);
    return () => stops.forEach((stop) => stop());
  }, [grid, shown]);

  // The largest a bar gets is a share of the window, so it's worked out again as that changes.
  useEffect(() => {
    const el = root.current;
    if (!grid || !el) return;
    const observer = new ResizeObserver(() => {
      for (const id of ["sidebar", "right", "bottom"] as const) {
        const { size, max } = edgeOf(id);
        const room = size === "width" ? el.clientWidth : el.clientHeight;
        const most = Math.max(SIZES[id].min, Math.round(room * max));
        grid
          .getPanel(id)
          ?.api.setConstraints(size === "width" ? { maximumWidth: most } : { maximumHeight: most });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [grid]);

  const { activity: noActivity = false } = hidden;
  useEffect(() => {
    const panel = grid?.getPanel("activity");
    if (!panel) return;
    const width = (noActivity ? 0 : SIZES.activity) + reserve;
    panel.api.setVisible(width > 0);
    panel.api.setConstraints({ minimumWidth: width, maximumWidth: width });
    if (width) panel.api.setSize({ width });
  }, [grid, noActivity, reserve]);

  // Only a finished drag counts, and one let go well inside a bar's smallest size closes it.
  const watchSash = (e: React.PointerEvent) => {
    const sash = (e.target as Element).closest(".dv-sash");
    if (!grid || !sash || sash.closest("[data-region]")) return;
    const done = (up: PointerEvent) => {
      window.removeEventListener("pointerup", done, true);
      window.removeEventListener("pointercancel", done, true);
      for (const [id, bar] of Object.entries(bars) as [ShellBar, ShellBarState][]) {
        const panel = grid.getPanel(id);
        const el = root.current?.querySelector(`[data-region="${id}"]`);
        if (!panel?.api.isVisible || !el) continue;
        const { size, inside } = edgeOf(id);
        const { min } = SIZES[id];
        if (panel.api[size] <= min && inside(el.getBoundingClientRect(), up) < min / 2)
          panel.api.setVisible(false);
        else bar.dragged();
      }
    };
    window.addEventListener("pointerup", done, true);
    window.addEventListener("pointercancel", done, true);
  };

  /** Double-clicking a border puts it back where it started. */
  const resetBorder = (e: React.MouseEvent) => {
    const sash = (e.target as Element).closest<HTMLElement>(".dv-sash");
    if (!grid || !sash) return;
    if (sash.closest("[data-region], .sp-float-layer")) return resetSplit(sash);
    for (const [id, bar] of Object.entries(bars) as [ShellBar, ShellBarState][]) {
      const el = root.current?.querySelector(`[data-region="${id}"]`);
      const { size, inside } = edgeOf(id);
      if (!el || !grid.getPanel(id)?.api.isVisible || sizeAlong(sash) !== size) continue;
      const line = sash.getBoundingClientRect();
      const at = { clientX: line.x + line.width / 2, clientY: line.y + line.height / 2 };
      const box = el.getBoundingClientRect();
      if (Math.abs(inside(box, at) - box[size]) < 6) return bar.resetSize();
    }
  };

  return (
    <div
      ref={root}
      className="dockview-theme-sprocket sp-shell relative min-h-0 flex-1 overflow-hidden"
      onPointerDownCapture={watchSash}
      onDoubleClickCapture={resetBorder}
    >
      <Regions.Provider value={regions}>
        <GridviewReact
          orientation={Orientation.VERTICAL}
          proportionalLayout={false}
          hideBorders
          components={components}
          onReady={({ api }) => {
            const add = (
              id: Region,
              options: Omit<Parameters<GridviewApi["addPanel"]>[0], "id" | "component">,
            ) => api.addPanel({ id, component: "region", ...options });
            add("editor", {
              minimumWidth: 120,
              minimumHeight: 100,
              priority: LayoutPriority.High,
            });
            add("title", {
              size: SIZES.title,
              minimumHeight: 0,
              maximumHeight: SIZES.title,
              position: { referencePanel: "editor", direction: "above" },
            });
            add("status", {
              size: SIZES.status,
              minimumHeight: 0,
              maximumHeight: SIZES.status,
              position: { referencePanel: "editor", direction: "below" },
            });
            const open = (id: ShellBar) => starts[id]?.start.open ?? false;
            const size = (id: ShellBar) => starts[id]?.start.width ?? SIZES[id].min;
            add("sidebar", {
              size: size("sidebar"),
              minimumWidth: SIZES.sidebar.min,
              position: { referencePanel: "editor", direction: "left" },
            });
            add("activity", {
              size: SIZES.activity,
              minimumWidth: SIZES.activity,
              maximumWidth: SIZES.activity,
              position: { referencePanel: "sidebar", direction: "left" },
            });
            add("right", {
              size: size("right"),
              minimumWidth: SIZES.right.min,
              position: { referencePanel: "editor", direction: "right" },
            });
            add("bottom", {
              size: size("bottom"),
              minimumHeight: SIZES.bottom.min,
              position: { referencePanel: "editor", direction: "below" },
            });
            for (const id of ["sidebar", "right", "bottom"] as const)
              if (!open(id)) api.getPanel(id)!.api.setVisible(false);
            setGrid(api);
          }}
        />
      </Regions.Provider>
      {children}
    </div>
  );
}

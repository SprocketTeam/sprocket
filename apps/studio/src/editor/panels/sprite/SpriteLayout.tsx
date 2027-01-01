import { RiArrowGoBackLine, RiArrowGoForwardLine, RiFilmLine, RiStackLine } from "@remixicon/react";
import { useRef, type ReactNode } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Toggle } from "@sprocket/ui/chrome/toggle";
import { ToggleGroup, ToggleGroupItem } from "@sprocket/ui/chrome/toggle-group";
import { Toolbar, ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import { undoFromMenu } from "../../../blocks/undoBridge.ts";
import type { Asset } from "../../../project/model.ts";
import { setSetting, useSetting } from "../../../settings.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { useEngagedKeys } from "../useEngagedKeys.ts";
import { FrameStrip } from "./FrameStrip.tsx";
import { useFramesOf } from "./frames.ts";
import { showFrames } from "./spriteSession.ts";

export interface ToolInfo<T extends string> {
  tool: T;
  label: string;
  key: string;
  icon: ReactNode;
}

/**
 * What Bitmap and Vector share: the options over the picture, tools on the left, colors and
 * layers on the right, and the animation's frames under it.
 */
export function SpriteLayout<T extends string>({
  asset,
  options,
  actions,
  tools,
  tool,
  onTool,
  onKey,
  side,
  problem,
  controls,
  children,
}: {
  asset: Asset;
  /** The tool's settings, which scroll when there's no room. */
  options: ReactNode;
  /** Buttons that stay put at the end of the bar. */
  actions: ReactNode;
  tools: ToolInfo<T>[];
  tool: T;
  onTool: (tool: T) => void;
  onKey: (e: KeyboardEvent) => void;
  side: ReactNode;
  problem: string;
  /** What's in the corner of the picture. */
  controls: ReactNode;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const showSide = useSetting("paint.showLayers");
  const strip = showFrames.useValue();
  const frames = useFramesOf(asset);
  const engage = useEngagedKeys(root, (e) => {
    const target = e.target as HTMLElement;
    if (target.closest?.("input, textarea, [contenteditable], [role=slider], [role=combobox]"))
      return;
    // Arrows on a handle resize.
    if (target.dataset.resizeHandle && /^(Arrow|Home|End|Page)/.test(e.key)) return;
    onKey(e);
  });
  return (
    <div
      ref={root}
      className="@container relative flex min-h-0 flex-1 flex-col text-xs outline-none"
      tabIndex={-1}
      onFocusCapture={engage}
      onPointerDownCapture={engage}
    >
      <Toolbar aria-label="Options" className="h-9 shrink-0 gap-0 border-b">
        {/* Only the settings scroll, so the buttons at the end stay put and nothing shrinks. */}
        <div className="flex h-full min-w-0 flex-1 items-center gap-3 scroll-fade-x scrollbar-none overflow-x-auto overflow-y-hidden px-2">
          {options}
        </div>
        <div className="flex shrink-0 items-center gap-0.5 pr-2 pl-1">
          {actions}
          <Hint label="Undo">
            <ToolbarButton
              size="icon-sm"
              variant="ghost"
              aria-label="Undo"
              onClick={() => undoFromMenu("undo")}
            >
              <RiArrowGoBackLine />
            </ToolbarButton>
          </Hint>
          <Hint label="Redo">
            <ToolbarButton
              size="icon-sm"
              variant="ghost"
              aria-label="Redo"
              onClick={() => undoFromMenu("redo")}
            >
              <RiArrowGoForwardLine />
            </ToolbarButton>
          </Hint>
          {frames && (
            <Hint label={strip ? "Hide Frames" : "Show Frames"}>
              <Toggle
                size="sm"
                aria-label="Frames"
                pressed={strip}
                onPressedChange={showFrames.set}
              >
                <RiFilmLine />
              </Toggle>
            </Hint>
          )}
          <Hint label={showSide ? "Hide Colors and Layers" : "Show Colors and Layers"}>
            <Toggle
              size="sm"
              aria-label="Colors and Layers"
              pressed={showSide}
              onPressedChange={(on) => setSetting("paint.showLayers", on)}
            >
              <RiStackLine />
            </Toggle>
          </Hint>
        </div>
      </Toolbar>
      <div className="relative flex min-h-0 flex-1">
        <ToggleGroup
          orientation="vertical"
          spacing={0.5}
          aria-label="Tools"
          value={[tool]}
          onValueChange={(value) => value[0] && onTool(value[0] as T)}
          className="shrink-0 content-start justify-start scrollbar-none overflow-y-auto rounded-none border-r p-1"
        >
          {tools.map((t) => (
            <Hint key={t.tool} label={`${t.label} (${t.key})`} side="right">
              <ToggleGroupItem value={t.tool} aria-label={t.label} className="px-0">
                {t.icon}
              </ToggleGroupItem>
            </Hint>
          ))}
        </ToggleGroup>
        <div className="relative flex min-w-0 flex-1">
          {children}
          <Toolbar
            aria-label="View"
            className="absolute right-2 bottom-2 z-20 max-w-[calc(100%-1rem)] gap-0.5 overflow-x-auto rounded-md border bg-background p-0.5 text-2xs shadow-sm"
          >
            {controls}
          </Toolbar>
          {problem && (
            <p className="absolute bottom-12 left-2 z-20 max-w-sm rounded-md border bg-background px-2 py-1 text-destructive">
              {problem}
            </p>
          )}
        </div>
        {showSide && (
          <div
            className={cn(
              "flex w-52 shrink-0 flex-col overflow-y-auto border-l bg-card",
              // Over the picture when there's no room beside it.
              "@max-lg:absolute @max-lg:inset-y-0 @max-lg:right-0 @max-lg:z-30 @max-lg:shadow-lg",
            )}
          >
            {side}
          </div>
        )}
      </div>
      {frames && strip && <FrameStrip frames={frames} asset={asset} />}
    </div>
  );
}

import { RiPauseLine, RiPlayLine } from "@remixicon/react";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Button } from "@sprocket/ui/chrome/button";
import type { Pixels } from "../../../project/sheetCutter.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { NumberEdit } from "../../../ui/NumberEdit.tsx";
import { FrameOrder, FrameOrderItem } from "../sprite/frameOrder.ts";
import { pixelsToUrl } from "./sheetImage.ts";

/** The cut frames, played as an animation and dragged into order. */
export function SliceStrip({
  frames,
  keys,
  onOrder,
  fps,
  onFps,
}: {
  frames: Pixels[];
  /** Each frame's cell. */
  keys: string[];
  onOrder: (keys: string[]) => void;
  fps: number;
  onFps: (fps: number) => void;
}) {
  const urls = useMemo(() => frames.map(pixelsToUrl), [frames]);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (!playing || !urls.length || fps <= 0) return;
    const timer = setInterval(() => setAt((i) => (i + 1) % urls.length), 1000 / fps);
    return () => clearInterval(timer);
  }, [playing, fps, urls.length]);
  const shownAt = at % Math.max(1, urls.length);
  const shown = urls[shownAt];
  return (
    <div className="flex h-28 shrink-0 items-stretch gap-3 border-t bg-card p-2">
      <div className="flex w-36 shrink-0 flex-col gap-1.5">
        <div className="flex items-center gap-1">
          <Hint label={!!urls.length && (playing ? "Pause" : "Play")}>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={playing ? "Pause" : "Play"}
              disabledWhy={!urls.length ? "There are no frames to play" : undefined}
              onClick={() => setPlaying(!playing)}
            >
              {playing ? <RiPauseLine /> : <RiPlayLine />}
            </Button>
          </Hint>
          <NumberEdit
            value={fps}
            defaultValue={8}
            min={1}
            max={60}
            lead="fps"
            onChange={(v) => onFps(v ?? 8)}
          />
        </div>
        <div
          className="flex min-h-0 flex-1 items-center justify-center rounded-sm border"
          style={{
            backgroundImage: "repeating-conic-gradient(var(--muted) 0 25%, transparent 0 50%)",
            backgroundSize: "12px 12px",
          }}
        >
          {shown && (
            <img
              src={shown}
              alt="Preview"
              className="max-h-full max-w-full object-contain"
              style={{ imageRendering: "pixelated" }}
            />
          )}
        </div>
      </div>
      <FrameOrder
        order={keys}
        onOrderChange={onOrder}
        aria-label="Frames"
        className="flex min-w-0 flex-1 items-center gap-1.5 scroll-fade-x scrollbar-none overflow-x-auto"
      >
        {({ order }) =>
          order.map((key, i) => {
            const from = keys.indexOf(key);
            return (
              <FrameOrderItem
                key={key}
                value={key}
                aria-label={`Frame ${i + 1}`}
                className={cn(
                  "flex shrink-0 flex-col items-center gap-0.5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring data-moving:opacity-40",
                )}
                onClick={() => {
                  setPlaying(false);
                  setAt(from);
                }}
              >
                <span
                  className={cn(
                    "flex size-16 items-center justify-center rounded-sm border p-1",
                    from === shownAt && "border-info",
                  )}
                >
                  <img
                    src={urls[from]}
                    alt=""
                    draggable={false}
                    className="pointer-events-none max-h-full max-w-full object-contain"
                    style={{ imageRendering: "pixelated" }}
                  />
                </span>
                <span className="text-2xs text-muted-fg tabular-nums">{i + 1}</span>
              </FrameOrderItem>
            );
          })
        }
      </FrameOrder>
    </div>
  );
}

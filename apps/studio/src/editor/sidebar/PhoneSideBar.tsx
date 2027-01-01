import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { SIZES } from "../shell/shellSizes.ts";
import { overlaySidebar, setPhoneSidebarWidth, usePhoneSidebarWidth } from "./sidebar.ts";

const MIN = 40;
const MAX = 75;
const CLOSE_BELOW = 25;
// Past this a drag snaps back to covering the editor.
const COVER_ABOVE = 85;

/**
 * Phones show the side bar over the editor at full width. Dragged narrower, it sits beside the
 * editor so dockview lays out in the rest; dragged past the minimum, it closes.
 */
export function PhoneSideBar({
  open,
  besideActivityBar,
  onReserve,
  children,
}: {
  open: boolean;
  besideActivityBar: boolean;
  /** The width the studio keeps free for it; none while it covers the editor. */
  onReserve: (width: number) => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const width = usePhoneSidebarWidth();
  const [drag, setDrag] = useState<number | null>(null);
  const percent = (clientX: number) => {
    const parent = box.current?.parentElement?.getBoundingClientRect();
    if (!parent) return width;
    return Math.min(100, Math.max(0, ((clientX - parent.left) / parent.width) * 100));
  };
  const settle = (at: number) => (at > COVER_ABOVE ? 100 : Math.min(MAX, Math.max(MIN, at)));
  const shown = drag === null ? width : Math.max(drag, CLOSE_BELOW);
  const covers = shown >= 100;
  useLayoutEffect(() => {
    onReserve(open && !covers ? (box.current?.offsetWidth ?? 0) : 0);
  }, [open, covers, shown, onReserve]);
  return (
    <div
      className="pointer-events-none absolute right-0 z-20"
      style={{
        left: besideActivityBar ? SIZES.activity : 0,
        top: "var(--shell-title)",
        bottom: "var(--shell-status)",
      }}
    >
      <div
        ref={box}
        style={{ width: `${shown}%` }}
        className={cn(
          "pointer-events-auto relative h-full overflow-hidden bg-card",
          !covers && "border-r",
          drag !== null && drag < CLOSE_BELOW && "opacity-60",
          !open && "hidden",
        )}
      >
        {children}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize side bar"
          aria-valuemin={MIN}
          aria-valuemax={100}
          aria-valuenow={Math.round(shown)}
          className={cn(
            "absolute inset-y-0 right-0 z-10 w-3 touch-none",
            "after:absolute after:inset-y-0 after:right-0 after:w-0.5 after:bg-primary after:opacity-0 after:transition-opacity",
            drag !== null && "after:opacity-100",
          )}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDrag(percent(e.clientX));
          }}
          onPointerMove={(e) => {
            if (drag !== null) setDrag(percent(e.clientX));
          }}
          onPointerUp={(e) => {
            if (drag === null) return;
            const at = percent(e.clientX);
            setDrag(null);
            if (at < CLOSE_BELOW) {
              setPhoneSidebarWidth(100);
              overlaySidebar.collapse();
            } else setPhoneSidebarWidth(settle(at));
          }}
          onPointerCancel={() => setDrag(null)}
        />
      </div>
    </div>
  );
}

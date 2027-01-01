import { useEffect } from "react";
import { createPortal } from "react-dom";
import { usePortalContainer } from "@sprocket/ui/lib/portal";
import { chip } from "./clickThrough.ts";

/** Names the node an Option-press picked, beside the pointer, for a moment. */
export function PickChip() {
  const shown = chip.useValue();
  const container = usePortalContainer();
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => chip.set(null), 1200);
    return () => clearTimeout(timer);
  }, [shown]);
  if (!shown || typeof document === "undefined") return null;
  return createPortal(
    <div
      key={shown.seq}
      className="pointer-events-none fixed z-50 rounded-md bg-tooltip px-1.5 py-0.5 text-xs text-tooltip-fg shadow-md"
      style={{ left: shown.x + 12, top: shown.y + 12 }}
    >
      {shown.text}
    </div>,
    container ?? document.body,
  );
}

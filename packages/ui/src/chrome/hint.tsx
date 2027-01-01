import { cn } from "@sprocket/ui/lib/utils";
import { useState, type PointerEvent, type ReactElement, type ReactNode } from "react";
import { hasText } from "../lib/disabled.ts";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip.tsx";

export type HintSide = "top" | "bottom" | "left" | "right";

export function Hint({
  label,
  side,
  sideOffset,
  children,
}: {
  label?: ReactNode;
  side?: HintSide;
  sideOffset?: number;
  children: ReactElement;
}) {
  if (!hasText(label)) return children;
  // The tooltip isn't in the page until it's needed, and a screen reader can read past without focus.
  const { "aria-label": name } = children.props as { "aria-label"?: string };
  const said = typeof label === "string" && label !== name ? label : undefined;
  return (
    <Tooltip>
      <TooltipTrigger aria-description={said} render={children} />
      <TooltipContent side={side} sideOffset={sideOffset}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

/** Where the pointer is, or the element itself when focus opened the hint. */
function createRest() {
  let el: Element | undefined;
  let at: { x: number; y: number } | undefined;
  let open = false;
  return {
    opened: (now: boolean) => void (open = now),
    /** Stays at the last place after the pointer leaves, so the hint closes where it was. */
    move(event: PointerEvent) {
      if (open && event.shiftKey && el === event.currentTarget) return;
      el = event.currentTarget;
      at = { x: event.clientX, y: event.clientY };
    },
    focus(target: Element) {
      el = target;
      // A click focuses too, and the hint belongs at the pointer then.
      if (target.matches(":focus-visible")) at = undefined;
    },
    cut: () => !!el && el.scrollWidth > el.clientWidth,
    anchor: {
      getBoundingClientRect: () =>
        at ? new DOMRect(at.x, at.y, 0, 0) : (el?.getBoundingClientRect() ?? new DOMRect()),
    },
  };
}

/**
 * A hint at the bottom right of the pointer that follows it, for a wide row or a name that's cut off, where a
 * tooltip would be far from the pointer. Holding Shift keeps it where it is. A button with only an icon takes `Hint`.
 */
export function PointerHint({
  label,
  whenCut,
  className,
  children,
}: {
  label?: ReactNode;
  /** Only while the element's text is cut off. */
  whenCut?: boolean;
  className?: string;
  children: ReactElement;
}) {
  const [rest] = useState(createRest);
  if (!hasText(label)) return children;
  return (
    <Tooltip
      delay={500}
      closeDelay={0}
      onOpenChange={(open, details) => {
        if (open && whenCut && !rest.cut()) details.cancel();
        else rest.opened(open);
      }}
    >
      <TooltipTrigger
        onPointerEnter={(event) => rest.move(event)}
        onPointerMove={(event) => rest.move(event)}
        onFocus={(event) => rest.focus(event.currentTarget)}
        render={children}
      />
      <TooltipContent
        anchor={rest.anchor}
        side="bottom"
        align="start"
        sideOffset={16}
        alignOffset={8}
        arrow={false}
        className={cn("pointer-events-none", className)}
      >
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

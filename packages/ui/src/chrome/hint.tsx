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

/** Where the pointer rested, or the element itself when focus opened the hint. */
function createRest() {
  let el: Element | undefined;
  let at: { x: number; y: number } | undefined;
  let shown = false;
  return {
    enter(event: PointerEvent) {
      el = event.currentTarget;
      this.move(event);
    },
    move(event: PointerEvent) {
      if (!shown) at = { x: event.clientX, y: event.clientY };
    },
    leave: () => void (at = undefined),
    focus: (target: Element) => void (el = target),
    show: (open: boolean) => void (shown = open),
    cut: () => !!el && el.scrollWidth > el.clientWidth,
    anchor: {
      getBoundingClientRect: () =>
        at ? new DOMRect(at.x, at.y, 0, 0) : (el?.getBoundingClientRect() ?? new DOMRect()),
    },
  };
}

/**
 * A hint at the bottom right of the pointer, for a wide row or a name that's cut off, where a
 * tooltip would be far from the pointer. A button with only an icon takes `Hint`.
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
        if (open && whenCut && !rest.cut()) return details.cancel();
        rest.show(open);
      }}
    >
      <TooltipTrigger
        onPointerEnter={(event) => rest.enter(event)}
        onPointerMove={(event) => rest.move(event)}
        onPointerLeave={() => rest.leave()}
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

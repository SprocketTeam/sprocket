"use client";

import * as React from "react";
import { flushSync } from "react-dom";
import * as TooltipPrimitive from "@ui-sdk/react/tooltip";
import { usePopupContainer } from "@sprocket/ui/lib/portal";
import { cn } from "@sprocket/ui/lib/utils";

const Timing = React.createContext({ delay: 0, closeDelay: 120 });

/** How long every tooltip inside waits to open and close, in milliseconds. */
function TooltipProvider({
  delay = 0,
  closeDelay = 120,
  children,
}: {
  delay?: number;
  closeDelay?: number;
  children: React.ReactNode;
}) {
  const timing = React.useMemo(() => ({ delay, closeDelay }), [delay, closeDelay]);
  return <Timing.Provider value={timing}>{children}</Timing.Provider>;
}

const createTooltipController = TooltipPrimitive.createTooltipController;

/** Whether the content is in the page. Closed tooltips were a quarter of the studio's elements. */
const Mounted = React.createContext({ mounted: true, mount: () => {}, unmount: () => {} });

function Tooltip({
  onOpenChangeComplete,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Tooltip>) {
  const timing = React.useContext(Timing);
  const [wanted, setWanted] = React.useState(false);
  // Only its own trigger can ask for the content, so one opened from elsewhere always has it.
  const always = !!props.controller || props.open !== undefined || !!props.defaultOpen;
  const stays = props.closeOnPress === false || !!props.toggleable;
  const presence = React.useMemo(
    () => ({
      mounted: always || wanted,
      mount: () => setWanted(true),
      unmount: () => !stays && flushSync(() => setWanted(false)),
    }),
    [always, stays, wanted],
  );
  return (
    <Mounted.Provider value={presence}>
      <TooltipPrimitive.Tooltip
        container={usePopupContainer()}
        {...timing}
        {...props}
        onOpenChangeComplete={(open) => {
          if (!open) setWanted(false);
          onOpenChangeComplete?.(open);
        }}
      />
    </Mounted.Provider>
  );
}

const named = (el: Element) =>
  ["aria-label", "aria-labelledby", "title"].some((name) => el.hasAttribute(name)) ||
  !!el.textContent.trim();

function TooltipTrigger({
  onPointerEnter,
  onPointerDownCapture,
  onKeyDownCapture,
  onFocus,
  ref,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.TooltipTrigger>) {
  const { mount, unmount } = React.useContext(Mounted);
  const trigger = React.useRef<HTMLElement | null>(null);
  // A button with only an icon takes its name from the content.
  React.useEffect(() => {
    if (trigger.current && !named(trigger.current)) mount();
  }, [mount]);
  return (
    <TooltipPrimitive.TooltipTrigger
      {...props}
      ref={(el: HTMLButtonElement | null) => {
        trigger.current = el;
        if (typeof ref === "function") return ref(el);
        if (ref) ref.current = el;
      }}
      onPointerEnter={(event) => {
        mount();
        onPointerEnter?.(event);
      }}
      // Gone before the press opens anything. A menu opened under a tooltip that's still there
      // belongs to the tooltip, so once that closes, the popover around both takes it as outside.
      onPointerDownCapture={(event) => {
        unmount();
        onPointerDownCapture?.(event);
      }}
      onKeyDownCapture={(event) => {
        if (["Enter", " ", "ArrowDown", "ArrowUp"].includes(event.key)) unmount();
        onKeyDownCapture?.(event);
      }}
      onFocus={(event) => {
        mount();
        onFocus?.(event);
      }}
    />
  );
}

function TooltipContent<Payload = unknown>({
  className,
  side = "top",
  sideOffset = 4,
  align = "center",
  alignOffset = 0,
  size = "default",
  arrow = size === "default",
  children,
  ...props
}: Omit<React.ComponentProps<typeof TooltipPrimitive.TooltipContent<Payload>>, "children"> & {
  // "lg" is for wide, rich, read-only content (previews); it uses popover colors
  size?: "default" | "lg";
  arrow?: boolean;
  children?: React.ReactNode | ((state: { payload?: Payload }) => React.ReactNode);
}) {
  if (!React.useContext(Mounted).mounted) return null;
  return (
    <TooltipPrimitive.TooltipContent<Payload>
      side={side}
      sideOffset={sideOffset}
      align={align}
      alignOffset={alignOffset}
      className={cn(
        "motion-tooltip w-fit origin-(--transform-origin) overflow-visible text-xs",
        size === "lg"
          ? "block max-w-sm rounded-lg bg-popover p-2.5 text-xs/relaxed text-popover-fg shadow-md ring-1 ring-fg/10"
          : "inline-flex max-w-xs items-center gap-1.5 rounded bg-tooltip px-2 py-1 text-[11px]/4 text-tooltip-fg shadow-md inset-ring inset-ring-fg/10",
        "has-data-[slot=kbd]:pr-1 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm",
        className,
      )}
      {...props}
    >
      {(state) => (
        <>
          {/* Scrolls inside, because the arrow sits outside the box. It lays out like the box does. */}
          <div className="max-h-80 min-w-0 overflow-y-auto [display:inherit] [flex-direction:inherit] [align-items:inherit] [gap:inherit]">
            {typeof children === "function" ? children(state) : children}
          </div>
          {arrow && (
            <TooltipPrimitive.TooltipArrow className="size-2 translate-y-[calc(-50%-2px)] rotate-45 rounded-[2px] border-fg/10 bg-tooltip fill-tooltip data-[side=bottom]:border-t data-[side=bottom]:border-l data-[side=inline-end]:border-b data-[side=inline-end]:border-l data-[side=inline-start]:border-t data-[side=inline-start]:border-r data-[side=left]:border-t data-[side=left]:border-r data-[side=right]:border-b data-[side=right]:border-l data-[side=top]:border-r data-[side=top]:border-b data-[side=bottom]:top-1 data-[side=inline-end]:top-1/2! data-[side=inline-end]:-left-1 data-[side=inline-end]:-translate-y-1/2 data-[side=inline-start]:top-1/2! data-[side=inline-start]:-right-1 data-[side=inline-start]:-translate-y-1/2 data-[side=left]:top-1/2! data-[side=left]:-right-1 data-[side=left]:-translate-y-1/2 data-[side=right]:top-1/2! data-[side=right]:-left-1 data-[side=right]:-translate-y-1/2 data-[side=top]:-bottom-2" />
          )}
        </>
      )}
    </TooltipPrimitive.TooltipContent>
  );
}

export { createTooltipController, Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };

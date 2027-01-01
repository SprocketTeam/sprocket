"use client";

import * as React from "react";
import { usePopupContainer } from "@sprocket/ui/lib/portal";
import * as PopoverPrimitive from "@ui-sdk/react/popover";
import { cn } from "@sprocket/ui/lib/utils";

/** Whether something is in a list or menu that was opened from inside a popover. */
function openedInside(target: EventTarget | null | undefined) {
  const popup = target instanceof Element && target.closest('[data-slot$="-content"]');
  if (!popup) return false;
  const triggers = popup.ownerDocument.querySelectorAll(
    '[data-slot="popover-content"] [aria-controls]',
  );
  return [...triggers].some((trigger) => {
    const id = CSS.escape(trigger.getAttribute("aria-controls")!);
    return !popup.contains(trigger) && (popup.matches(`#${id}`) || !!popup.querySelector(`#${id}`));
  });
}

function Popover({
  onOpenChange,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Popover>) {
  return (
    <PopoverPrimitive.Popover
      container={usePopupContainer()}
      {...props}
      onOpenChange={(open, details) => {
        // ui-sdk (0.1.0-beta.26) doesn't know that a searchable list belongs to the popover around it.
        if (!open && details.reason === "focus-out" && openedInside(details.event?.target))
          return details.cancel();
        onOpenChange?.(open, details);
      }}
    />
  );
}

function PopoverTrigger({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.PopoverTrigger>) {
  return <PopoverPrimitive.PopoverTrigger {...props} />;
}

function PopoverContent({
  className,
  align = "center",
  alignOffset = 0,
  side = "bottom",
  sideOffset = 4,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.PopoverContent>) {
  return (
    <PopoverPrimitive.PopoverContent
      align={align}
      alignOffset={alignOffset}
      side={side}
      sideOffset={sideOffset}
      className={cn(
        "motion-popup flex overflow-visible w-72 origin-(--transform-origin) flex-col gap-4 rounded-lg bg-popover p-2.5 text-xs text-popover-fg shadow-md ring-1 ring-fg/10 outline-hidden",
        className,
      )}
      {...props}
    />
  );
}

function PopoverHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="popover-header"
      className={cn("flex flex-col gap-1 text-xs", className)}
      {...props}
    />
  );
}

function PopoverTitle({
  className,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.PopoverTitle>) {
  return (
    <PopoverPrimitive.PopoverTitle className={cn("text-sm font-medium", className)} {...props} />
  );
}

function PopoverDescription({
  className,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.PopoverDescription>) {
  return (
    <PopoverPrimitive.PopoverDescription className={cn("text-muted-fg", className)} {...props} />
  );
}

export { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger };

import type * as React from "react";
import {
  createHoverCardController,
  HoverCardContent as ContentPrimitive,
  HoverCard as HoverCardPrimitive,
  HoverCardTrigger as TriggerPrimitive,
} from "@ui-sdk/react/hover-card";
import { cn } from "@sprocket/ui/lib/utils";
import { usePopupContainer } from "@sprocket/ui/lib/portal";

function HoverCard(props: React.ComponentProps<typeof HoverCardPrimitive>) {
  return <HoverCardPrimitive container={usePopupContainer()} {...props} />;
}

/** A link, and pressing it follows it: a tap never opens the card, so the page it goes to has the same. */
function HoverCardTrigger(props: React.ComponentProps<typeof TriggerPrimitive>) {
  return <TriggerPrimitive {...props} />;
}

function HoverCardContent<Payload>({
  className,
  side = "bottom",
  sideOffset = 4,
  align = "center",
  ...props
}: Omit<React.ComponentProps<typeof ContentPrimitive<Payload>>, "className"> & {
  className?: string;
}) {
  return (
    <ContentPrimitive
      align={align}
      side={side}
      sideOffset={sideOffset}
      className={cn(
        "motion-popup w-72 origin-(--transform-origin) rounded-lg bg-popover p-2.5 text-xs/relaxed text-popover-fg shadow-md ring-1 ring-fg/10 outline-hidden",
        className,
      )}
      {...props}
    />
  );
}

export { createHoverCardController, HoverCard, HoverCardContent, HoverCardTrigger };

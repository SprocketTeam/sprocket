import type * as React from "react";
import * as SegmentedControlPrimitive from "@ui-sdk/react/segmented-control";
import { cn } from "@sprocket/ui/lib/utils";
import { hasText, isDisabled } from "../lib/disabled.ts";
import { hintFor } from "../lib/hint-for.ts";

/** One of a few short choices, all in view. The mark behind the choice slides to the new one. */
function SegmentedControl({
  className,
  children,
  disabledWhy,
  ...props
}: Omit<React.ComponentProps<typeof SegmentedControlPrimitive.SegmentedControl>, "children"> & {
  children?: React.ReactNode;
  /** Why it's disabled, shown as a hint. Giving one disables it. */
  disabledWhy?: string;
}) {
  return (
    <SegmentedControlPrimitive.SegmentedControl
      className={cn(
        "relative inline-flex w-fit items-center gap-0.5 rounded-lg bg-muted/50 p-[3px] text-muted-fg data-disabled:opacity-50",
        className,
      )}
      {...props}
      disabled={isDisabled(props.disabled, disabledWhy)}
      {...hintFor(disabledWhy)}
    >
      <SegmentedControlPrimitive.SegmentedControlIndicator className="absolute top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width) rounded-md bg-background shadow-[0_0_0_1px_var(--border),0_1px_2px_rgb(0_0_0/0.06)] transition-[left,top,width,height] duration-(--motion-enter) ease-(--motion-ease-out) data-[activation-direction=none]:transition-none dark:shadow-none" />
      {children}
    </SegmentedControlPrimitive.SegmentedControl>
  );
}

function SegmentedControlItem({
  className,
  disabledWhy,
  ...props
}: React.ComponentProps<typeof SegmentedControlPrimitive.SegmentedControlItem> & {
  disabledWhy?: string;
}) {
  return (
    <SegmentedControlPrimitive.SegmentedControlItem
      className={cn(
        "motion-hover relative inline-flex h-6 min-w-6 flex-auto cursor-interactive items-center justify-center gap-1 rounded-md px-2 text-xs whitespace-nowrap outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-ring/50 data-checked:text-fg data-disabled:cursor-default [&_svg]:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0",
        hasText(disabledWhy) && "disabled:pointer-events-auto",
        className,
      )}
      {...props}
      disabled={isDisabled(props.disabled, disabledWhy)}
      {...hintFor(disabledWhy)}
    />
  );
}

export { SegmentedControl, SegmentedControlItem };

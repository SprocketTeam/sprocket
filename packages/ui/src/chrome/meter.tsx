import type { ComponentProps } from "react";
import * as MeterPrimitive from "@ui-sdk/react/meter";
import { cn } from "@sprocket/ui/lib/utils";

function Meter({ className, ...props }: ComponentProps<typeof MeterPrimitive.Meter>) {
  return (
    <MeterPrimitive.Meter
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-2", className)}
      {...props}
    />
  );
}

function MeterTrack({ className, ...props }: ComponentProps<typeof MeterPrimitive.MeterTrack>) {
  return (
    <MeterPrimitive.MeterTrack
      className={cn("relative flex h-1 w-full overflow-hidden rounded-full bg-muted", className)}
      {...props}
    />
  );
}

function MeterIndicator({
  className,
  ...props
}: ComponentProps<typeof MeterPrimitive.MeterIndicator>) {
  return (
    <MeterPrimitive.MeterIndicator
      className={cn("h-full bg-primary transition-[width]", className)}
      {...props}
    />
  );
}

function MeterLabel({ className, ...props }: ComponentProps<typeof MeterPrimitive.MeterLabel>) {
  return (
    <MeterPrimitive.MeterLabel
      className={cn("text-xs/relaxed font-medium", className)}
      {...props}
    />
  );
}

function MeterValue({ className, ...props }: ComponentProps<typeof MeterPrimitive.MeterValue>) {
  return (
    <MeterPrimitive.MeterValue
      className={cn("ml-auto text-xs/relaxed text-muted-fg tabular-nums", className)}
      {...props}
    />
  );
}

/** One part of a measurement, beside the others in a `MeterTrack` instead of its indicator. */
function MeterPart({
  share,
  className,
  style,
  ...props
}: ComponentProps<"span"> & {
  /** From 0 to 1, of the whole track. */
  share: number;
}) {
  return (
    <span
      data-slot="meter-part"
      // Something small still shows.
      style={{ width: `${share * 100}%`, ...style }}
      className={cn("h-full min-w-1 shrink-0 transition-[width,opacity]", className)}
      {...props}
    />
  );
}

export { Meter, MeterTrack, MeterIndicator, MeterLabel, MeterPart, MeterValue };

import type { ComponentProps, ReactNode } from "react";
import * as ProgressPrimitive from "@ui-sdk/react/progress";
import { cn } from "@sprocket/ui/lib/utils";

function Progress({
  className,
  children,
  value,
  ...props
}: Omit<ComponentProps<typeof ProgressPrimitive.Progress>, "children"> & { children?: ReactNode }) {
  return (
    <ProgressPrimitive.Progress
      value={value}
      className={cn("flex flex-wrap gap-3", className)}
      {...props}
    >
      {children}
      <ProgressTrack>
        <ProgressIndicator />
      </ProgressTrack>
    </ProgressPrimitive.Progress>
  );
}

function ProgressTrack({
  className,
  ...props
}: ComponentProps<typeof ProgressPrimitive.ProgressTrack>) {
  return (
    <ProgressPrimitive.ProgressTrack
      className={cn(
        "relative flex h-1 w-full items-center overflow-x-hidden rounded-md bg-muted",
        className,
      )}
      {...props}
    />
  );
}

function ProgressIndicator({
  className,
  ...props
}: ComponentProps<typeof ProgressPrimitive.ProgressIndicator>) {
  return (
    <ProgressPrimitive.ProgressIndicator
      className={cn("h-full bg-primary transition-all", className)}
      {...props}
    />
  );
}

function ProgressLabel({
  className,
  ...props
}: ComponentProps<typeof ProgressPrimitive.ProgressLabel>) {
  return (
    <ProgressPrimitive.ProgressLabel
      className={cn("text-xs/relaxed font-medium", className)}
      {...props}
    />
  );
}

function ProgressValue({
  className,
  ...props
}: ComponentProps<typeof ProgressPrimitive.ProgressValue>) {
  return (
    <ProgressPrimitive.ProgressValue
      className={cn("ml-auto text-xs/relaxed text-muted-fg tabular-nums", className)}
      {...props}
    />
  );
}

export { Progress, ProgressTrack, ProgressIndicator, ProgressLabel, ProgressValue };

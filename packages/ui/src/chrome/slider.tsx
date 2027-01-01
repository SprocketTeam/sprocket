import type * as React from "react";
import {
  SliderControl,
  SliderIndicator,
  Slider as SliderRoot,
  SliderThumb,
  SliderTrack,
} from "@ui-sdk/react/slider";
import { cn } from "@sprocket/ui/lib/utils";

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  thumbLabel,
  onReset,
  ...props
}: React.ComponentProps<typeof SliderRoot> & {
  /** Shown inside the thumb, which widens into a pill to hold it. */
  thumbLabel?: (value: number) => React.ReactNode;
  /** Puts the default back; a double-click calls it. */
  onReset?: () => void;
}) {
  const given = value ?? defaultValue;
  const _values = Array.isArray(given) ? given : typeof given === "number" ? [given] : [min, max];

  return (
    <SliderRoot
      className={cn("data-horizontal:w-full data-vertical:h-full", className)}
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      thumbAlignment="edge"
      onDoubleClick={onReset}
      {...props}
    >
      <SliderControl className="relative flex w-full touch-none items-center select-none data-disabled:opacity-50 data-vertical:h-full data-vertical:min-h-40 data-vertical:w-auto data-vertical:flex-col">
        <SliderTrack className="relative grow overflow-hidden rounded-md bg-muted select-none data-horizontal:h-1 data-horizontal:w-full data-vertical:h-full data-vertical:w-1">
          <SliderIndicator className="bg-primary select-none data-horizontal:h-full data-vertical:w-full" />
        </SliderTrack>
        {Array.from({ length: _values.length }, (_, index) => (
          <SliderThumb
            key={index}
            index={index}
            className={cn(
              "relative flex h-4 shrink-0 items-center justify-center rounded-full border border-ring bg-white text-[0.625rem] leading-none font-medium text-zinc-900 tabular-nums shadow-sm ring-ring/30 transition-[color,box-shadow] select-none after:absolute after:-inset-2 hover:ring-2 focus-visible:ring-2 focus-visible:outline-hidden active:ring-2 disabled:pointer-events-none disabled:opacity-50",
              thumbLabel ? "h-5 min-w-7 px-1" : "w-4",
            )}
          >
            {thumbLabel?.(_values[index] ?? min)}
          </SliderThumb>
        ))}
      </SliderControl>
    </SliderRoot>
  );
}

export { Slider };

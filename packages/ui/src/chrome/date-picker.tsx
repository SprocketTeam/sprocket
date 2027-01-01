import { RiArrowLeftSLine, RiArrowRightSLine, RiCalendarLine } from "@remixicon/react";
import {
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
  DatePicker as DatePickerPrimitive,
  DatePickerContent,
  DatePickerInput,
  DatePickerTrigger,
} from "@ui-sdk/react/date-picker";
import type { ComponentProps } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Button } from "@sprocket/ui/chrome/button";
import { fieldBox, fieldFocus } from "@sprocket/ui/lib/field";
import { usePopupContainer } from "@sprocket/ui/lib/portal";

type RootProps = ComponentProps<typeof DatePickerPrimitive>;

/** A day, typed or picked from a calendar, as `2026-12-31`. The `id` goes to its field. */
function DatePicker({
  id,
  value,
  onValueChange,
  className,
  ...props
}: Omit<RootProps, "mode" | "value" | "onValueChange" | "children" | "className"> & {
  value: string | null;
  onValueChange: (value: string | null) => void;
  className?: string;
}) {
  return (
    <DatePickerPrimitive
      container={usePopupContainer()}
      value={value}
      onValueChange={(next) => onValueChange(typeof next === "string" ? next : null)}
      className={cn(
        fieldBox,
        fieldFocus,
        "flex w-full min-w-0 items-center text-xs/relaxed",
        className,
      )}
      {...props}
    >
      <DatePickerInput
        id={id}
        data-field-control=""
        className="h-full min-w-0 flex-1 bg-transparent px-2 text-[length:inherit] outline-none placeholder:text-muted-fg"
      />
      <DatePickerTrigger
        aria-label="Open calendar"
        className="mr-0.5"
        render={<Button variant="ghost" size="icon-sm" />}
      >
        <RiCalendarLine />
      </DatePickerTrigger>
      <DatePickerContent className="motion-popup grid w-fit origin-(--transform-origin) gap-2 rounded-lg bg-popover p-3 text-xs text-popover-fg shadow-md ring-1 ring-fg/10 outline-hidden">
        <div className="flex items-center justify-between">
          <CalendarPrevious render={<Button variant="ghost" size="icon" />}>
            <RiArrowLeftSLine />
          </CalendarPrevious>
          <CalendarHeading className="text-sm font-medium" />
          <CalendarNext render={<Button variant="ghost" size="icon" />}>
            <RiArrowRightSLine />
          </CalendarNext>
        </div>
        <CalendarGrid className="border-collapse">
          <CalendarWeekdays>
            {(index) => (
              <CalendarWeekday index={index} className="size-8 font-normal text-muted-fg">
                {({ label }) => label.slice(0, 2)}
              </CalendarWeekday>
            )}
          </CalendarWeekdays>
          <CalendarWeeks>
            {(cell) => (
              <CalendarDay
                value={cell.date}
                className="motion-hover size-8 rounded-md p-0 text-center outline-none select-none hover:not-data-disabled:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset data-disabled:opacity-40 data-outside:text-muted-fg data-today:font-semibold data-[selected]:bg-primary data-[selected]:text-primary-fg"
              />
            )}
          </CalendarWeeks>
        </CalendarGrid>
      </DatePickerContent>
    </DatePickerPrimitive>
  );
}

export { DatePicker };

import * as NumberFieldPrimitive from "@ui-sdk/react/number-input";
import { RiAddLine, RiArrowLeftRightLine, RiSubtractLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { fieldBox, fieldFocus } from "@sprocket/ui/lib/field";
import { useRef, type ComponentProps, type ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@sprocket/ui/chrome/tooltip";

type NumberInputProps = Omit<ComponentProps<typeof NumberFieldPrimitive.NumberInput>, "children">;

type NumberFieldProps = NumberInputProps & {
  // "stepper" has − and + buttons; "scrub" has a drag handle at the end of the input and no buttons
  variant?: "stepper" | "scrub";
  // Replaces the default scrub handle when variant is "scrub"
  scrub?: ReactNode;
  // A label that scrubs the value when dragged; the field then renders as a label cell plus an input cell
  label?: ReactNode;
  // A label inside the box at the start that scrubs the value when dragged (x and y of a vector)
  lead?: ReactNode;
  placeholder?: string;
  invalid?: boolean;
  inputClassName?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
};

/** Keeps a number as it was typed: ui-sdk would move it to the nearest step, so 3.5 became 4. */
function useTyped({ min, max, onValueChange, onValueCommit }: NumberInputProps) {
  const typed = useRef<number | null>(null);
  const kept = () => {
    if (typed.current === null) return null;
    return Math.min(max ?? Infinity, Math.max(min ?? -Infinity, typed.current));
  };
  return {
    onValueChange: ((value, details) => {
      if (details.reason === "input-change") typed.current = value;
      else if (details.reason === "input-commit") {
        const own = kept();
        if (own !== null && own !== value) {
          details.cancel();
          if (own !== typed.current) onValueChange?.(own, details);
          return;
        }
      } else typed.current = null;
      onValueChange?.(value, details);
    }) satisfies NumberInputProps["onValueChange"],
    onValueCommit: ((value, details) => {
      const own = details.reason === "input-commit" ? kept() : null;
      typed.current = null;
      onValueCommit?.(own ?? value, details);
    }) satisfies NumberInputProps["onValueCommit"],
  };
}

const STEP =
  "flex size-6 shrink-0 items-center justify-center text-muted-fg transition-colors hover:text-fg disabled:opacity-40 [&_svg]:size-3.5";

type NumberFieldScrubProps = ComponentProps<typeof NumberFieldPrimitive.NumberInputScrubArea> & {
  tooltip?: ReactNode;
  icon?: ReactNode;
  side?: "top" | "bottom" | "left" | "right";
  sideOffset?: number;
};

function NumberFieldScrub({
  tooltip = "Scrub value",
  icon = <RiArrowLeftRightLine />,
  side,
  sideOffset,
  className,
  ...props
}: NumberFieldScrubProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <NumberFieldPrimitive.NumberInputScrubArea
            className={cn(
              "mr-0.5 flex size-6 shrink-0 cursor-scrub items-center justify-center rounded-sm text-muted-fg hover:bg-accent hover:text-fg [&_svg]:size-3.5",
              className,
            )}
            {...props}
          >
            {icon}
            <NumberFieldPrimitive.NumberInputScrubAreaCursor className="text-fg drop-shadow-sm">
              <RiArrowLeftRightLine className="size-4" />
            </NumberFieldPrimitive.NumberInputScrubAreaCursor>
          </NumberFieldPrimitive.NumberInputScrubArea>
        }
      />
      <TooltipContent side={side} sideOffset={sideOffset}>
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
}

function NumberField({
  id,
  variant = "stepper",
  scrub: scrubControl,
  label,
  lead,
  placeholder,
  invalid,
  className,
  inputClassName,
  "aria-label": ariaLabel,
  "aria-describedby": describedBy,
  ...props
}: NumberFieldProps) {
  const scrub = variant === "scrub";
  const typed = useTyped(props);
  const group = (
    <NumberFieldPrimitive.NumberInputGroup
      className={cn(
        fieldBox,
        fieldFocus,
        "flex w-full min-w-0 items-center data-disabled:opacity-50",
      )}
    >
      {!scrub && (
        <NumberFieldPrimitive.NumberInputDecrement
          aria-label="Decrease"
          className={cn(STEP, "ml-0.5")}
        >
          <RiSubtractLine />
        </NumberFieldPrimitive.NumberInputDecrement>
      )}
      {lead && (
        <NumberFieldPrimitive.NumberInputScrubArea className="flex h-full shrink-0 cursor-scrub touch-none items-center pl-2 pr-0.5 font-mono text-xs text-muted-fg select-none hover:text-fg">
          {lead}
          <NumberFieldPrimitive.NumberInputScrubAreaCursor className="text-fg drop-shadow-sm">
            <RiArrowLeftRightLine className="size-4" />
          </NumberFieldPrimitive.NumberInputScrubAreaCursor>
        </NumberFieldPrimitive.NumberInputScrubArea>
      )}
      <NumberFieldPrimitive.NumberInputControl
        data-field-control=""
        id={id}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        className={cn(
          "h-full w-full min-w-0 bg-transparent px-1.5 text-xs/relaxed tabular-nums outline-none placeholder:text-muted-fg",
          scrub ? (lead ? "pl-1.5 text-left" : "pl-2 text-left") : "text-center",
          inputClassName,
        )}
      />
      {scrub && (scrubControl ?? <NumberFieldScrub />)}
      {!scrub && (
        <NumberFieldPrimitive.NumberInputIncrement
          aria-label="Increase"
          className={cn(STEP, "mr-0.5")}
        >
          <RiAddLine />
        </NumberFieldPrimitive.NumberInputIncrement>
      )}
    </NumberFieldPrimitive.NumberInputGroup>
  );
  return (
    <NumberFieldPrimitive.NumberInput
      className={cn("flex w-full min-w-0 items-center", label && "contents", className)}
      {...props}
      {...typed}
    >
      {label ? (
        <>
          <NumberFieldPrimitive.NumberInputScrubArea
            data-scrub-label=""
            className="flex min-w-0 cursor-scrub touch-none items-stretch select-none [&_label]:cursor-[inherit]"
          >
            {label}
            <NumberFieldPrimitive.NumberInputScrubAreaCursor className="text-fg drop-shadow-sm">
              <RiArrowLeftRightLine className="size-4" />
            </NumberFieldPrimitive.NumberInputScrubAreaCursor>
          </NumberFieldPrimitive.NumberInputScrubArea>
          <div className="flex min-w-0 flex-1 items-center gap-1">{group}</div>
        </>
      ) : (
        group
      )}
    </NumberFieldPrimitive.NumberInput>
  );
}

// Only the scrubbing label, for a value edited by some other control (a combobox with keywords)
function NumberFieldScrubLabel({
  children,
  className,
  ...props
}: NumberInputProps & { children: ReactNode }) {
  return (
    <NumberFieldPrimitive.NumberInput className={cn("contents", className)} {...props}>
      <NumberFieldPrimitive.NumberInputScrubArea
        data-scrub-label=""
        className="flex min-w-0 cursor-scrub touch-none items-stretch select-none [&_label]:cursor-[inherit]"
      >
        {children}
        <NumberFieldPrimitive.NumberInputScrubAreaCursor className="text-fg drop-shadow-sm">
          <RiArrowLeftRightLine className="size-4" />
        </NumberFieldPrimitive.NumberInputScrubAreaCursor>
      </NumberFieldPrimitive.NumberInputScrubArea>
      <NumberFieldPrimitive.NumberInputControl hidden tabIndex={-1} aria-hidden />
    </NumberFieldPrimitive.NumberInput>
  );
}

export { NumberField, NumberFieldScrub, NumberFieldScrubLabel };
export type { NumberFieldProps, NumberFieldScrubProps };

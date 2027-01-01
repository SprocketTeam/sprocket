import type { ComponentProps } from "react";
import { CheckboxIndicator, Checkbox as CheckboxPrimitive } from "@ui-sdk/react/checkbox";
import { cn } from "@sprocket/ui/lib/utils";
import { RiCheckLine, RiSubtractLine } from "@remixicon/react";
import { isDisabled } from "../lib/disabled.ts";
import { hintFor } from "../lib/hint-for.ts";

function Checkbox({
  className,
  disabledWhy,
  onCheckedChange,
  ...props
}: Omit<ComponentProps<typeof CheckboxPrimitive>, "onCheckedChange"> & {
  /** Always true or false: only `checked` can be "indeterminate". */
  onCheckedChange?: (checked: boolean) => void;
  /** Why it's disabled, shown as a hint. Giving one disables it. */
  disabledWhy?: string;
}) {
  return (
    <CheckboxPrimitive
      className={cn(
        "peer relative flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input transition-shadow outline-none group-has-disabled/field:opacity-50 group-has-[:focus-visible]/field-label:ring-0 group-has-[:focus-visible]/field-label:not-data-checked:border-input after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 aria-invalid:aria-checked:border-primary dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-fg group-has-[:focus-visible]/field-label:data-checked:border-primary dark:data-checked:bg-primary data-indeterminate:border-primary data-indeterminate:bg-primary data-indeterminate:text-primary-fg dark:data-indeterminate:bg-primary",
        className,
      )}
      {...props}
      onCheckedChange={(checked) => onCheckedChange?.(checked === true)}
      disabled={isDisabled(props.disabled, disabledWhy)}
      {...hintFor(disabledWhy)}
    >
      <CheckboxIndicator className="grid place-content-center text-current transition-none [&>svg]:size-3.5">
        {props.checked === "indeterminate" ? <RiSubtractLine /> : <RiCheckLine />}
      </CheckboxIndicator>
    </CheckboxPrimitive>
  );
}

export { Checkbox };

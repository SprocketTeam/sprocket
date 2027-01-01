import { Button as ButtonPrimitive } from "@ui-sdk/react/button";
import type { VariantProps } from "class-variance-authority";
import { cn } from "@sprocket/ui/lib/utils";
import { useState, type ComponentProps, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./alert-dialog.tsx";
import { buttonVariants } from "../lib/button-variants.ts";
import { hasText, isDisabled } from "../lib/disabled.ts";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip.tsx";
import { hintFor } from "../lib/hint-for.ts";

type ButtonConfirm = {
  title: ReactNode;
  description?: ReactNode;
  action?: string;
  destructive?: boolean;
};

// A disabled button keeps pointer events for its tooltip, so hover colors are dropped instead.
function withoutHover(classes: string) {
  return classes
    .split(/\s+/)
    .filter(
      (token) =>
        !token
          .split(/:(?![^[]*\])/)
          .slice(0, -1)
          .includes("hover"),
    )
    .join(" ");
}

function Button({
  className,
  variant = "default",
  size = "default",
  tooltip,
  tooltipSide,
  tooltipOffset,
  confirm,
  onClick,
  disabledWhy,
  ...props
}: ComponentProps<typeof ButtonPrimitive> &
  VariantProps<typeof buttonVariants> & {
    tooltip?: ReactNode;
    tooltipSide?: "top" | "bottom" | "left" | "right";
    tooltipOffset?: number;
    /** Asks in an alert dialog first; `onClick` runs only if confirmed. */
    confirm?: ButtonConfirm;
    /** Why it's disabled, shown as a hint. Giving one disables the button. */
    disabledWhy?: string;
  }) {
  const [asking, setAsking] = useState(false);
  const disabled = isDisabled(props.disabled, disabledWhy);
  const hasTooltip = hasText(tooltip) && !hasText(disabledWhy);
  const label =
    hasText(tooltip) &&
    typeof tooltip === "string" &&
    !props["aria-label"] &&
    !props["aria-labelledby"] &&
    String(size).startsWith("icon")
      ? tooltip
      : undefined;
  const merged = cn(buttonVariants({ variant, size, className }));
  const classes = disabled ? withoutHover(merged) : merged;
  const button = (
    <ButtonPrimitive
      className={classes}
      focusableWhenDisabled={hasTooltip || hasText(disabledWhy)}
      {...props}
      disabled={disabled}
      {...hintFor(disabledWhy)}
      {...(confirm ? null : { onClick })}
      {...(label ? { "aria-label": label } : null)}
    />
  );
  const trigger = confirm ? <AlertDialogTrigger render={button} /> : button;
  const shown = hasTooltip ? (
    <Tooltip>
      <TooltipTrigger render={trigger} />
      <TooltipContent side={tooltipSide} sideOffset={tooltipOffset}>
        {tooltip}
      </TooltipContent>
    </Tooltip>
  ) : (
    trigger
  );
  if (!confirm) return shown;
  return (
    <AlertDialog open={asking} onOpenChange={setAsking}>
      {shown}
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{confirm.title}</AlertDialogTitle>
          {confirm.description && (
            <AlertDialogDescription>{confirm.description}</AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant={confirm.destructive === false ? "default" : "destructive"}
            onClick={(event, details) => {
              setAsking(false);
              onClick?.(event, details);
            }}
          >
            {confirm.action ?? "Continue"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export { Button, buttonVariants, type ButtonConfirm };

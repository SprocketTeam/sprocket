import { Button as ButtonPrimitive } from "@ui-sdk/react/button";
import { cva, type VariantProps } from "class-variance-authority";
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
import { hasText, isDisabled } from "../lib/disabled.ts";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip.tsx";
import { hintFor } from "../lib/hint-for.ts";

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-md border border-transparent bg-clip-padding text-xs/relaxed font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 not-data-disabled:active:not-aria-[haspopup]:translate-y-px disabled:cursor-not-allowed data-disabled:cursor-not-allowed data-disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-fg hover:bg-primary/80",
        outline:
          "border-input hover:bg-input/50 hover:text-fg aria-expanded:bg-accent aria-expanded:text-fg dark:bg-input/30",
        secondary:
          "bg-secondary text-secondary-fg hover:bg-[color-mix(in_oklch,var(--secondary),var(--fg)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-fg",
        ghost:
          "hover:bg-accent hover:text-fg aria-expanded:bg-accent aria-expanded:text-fg dark:hover:bg-accent/50",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-7 gap-1 px-2 text-xs/relaxed has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        xs: "h-5 gap-1 rounded-sm px-2 text-[0.625rem] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-2.5",
        sm: "h-6 gap-1 px-2 text-xs/relaxed has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        lg: "h-8 gap-1 px-2.5 text-xs/relaxed has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-4",
        icon: "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-2xs": "size-4 rounded-full [&_svg:not([class*='size-'])]:size-2",
        "icon-xs": "size-5 rounded-sm [&_svg:not([class*='size-'])]:size-2.5",
        "icon-sm": "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-lg": "size-8 [&_svg:not([class*='size-'])]:size-4",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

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

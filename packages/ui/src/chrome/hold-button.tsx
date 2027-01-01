import { bindHold } from "@ui-sdk/core";
import { cn } from "@sprocket/ui/lib/utils";
import * as React from "react";
import { Button } from "./button.tsx";

/** A button that acts once it's been held, for what can't be undone. Its label says to hold it. */
function HoldButton({
  onHold,
  delay = 1000,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "onClick" | "confirm" | "ref" | "children"> & {
  children: React.ReactNode;
  onHold: () => void;
  delay?: number;
}) {
  const button = React.useRef<HTMLButtonElement>(null);
  const run = React.useEffectEvent(onHold);
  const pressed = React.useRef(false);
  React.useEffect(
    () =>
      bindHold(button.current!, {
        delay,
        onPress: () => void (pressed.current = true),
        onHold: () => run(),
        // No click follows one that was held or canceled.
        onEnd: ({ held, canceled }) => {
          if (held || canceled) pressed.current = false;
        },
      }),
    [delay],
  );
  return (
    <Button
      ref={button}
      variant="destructive"
      {...props}
      className={cn("group/hold relative overflow-hidden", className)}
      onClick={() => {
        // A screen reader clicks without a press, so it can't hold.
        if (!pressed.current) onHold();
        pressed.current = false;
      }}
    >
      <span
        aria-hidden
        className="absolute inset-0 origin-left scale-x-0 bg-destructive/30 transition-transform duration-150 group-data-holding/hold:scale-x-100 group-data-holding/hold:duration-(--hold-delay) group-data-holding/hold:ease-linear"
      />
      <span className="relative inline-flex items-center gap-[inherit]">{children}</span>
    </Button>
  );
}

export { HoldButton };

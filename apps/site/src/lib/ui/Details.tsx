import { cn } from "@sprocket/ui/lib/utils";
import type { ComponentProps } from "react";

/** A few short facts beside each other, one element each. */
export function Details({ className, ...props }: ComponentProps<"span">) {
  return <span className={cn("flex flex-wrap gap-x-3 gap-y-0.5", className)} {...props} />;
}

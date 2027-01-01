import { cn } from "@sprocket/ui/lib/utils";
import type { ComponentProps } from "react";
import * as CollapsiblePrimitive from "@ui-sdk/react/collapsible";

function Collapsible({ ...props }: ComponentProps<typeof CollapsiblePrimitive.Collapsible>) {
  return <CollapsiblePrimitive.Collapsible {...props} />;
}

function CollapsibleTrigger({
  ...props
}: ComponentProps<typeof CollapsiblePrimitive.CollapsibleTrigger>) {
  return <CollapsiblePrimitive.CollapsibleTrigger {...props} />;
}

function CollapsibleContent({
  className,
  ...props
}: ComponentProps<typeof CollapsiblePrimitive.CollapsiblePanel>) {
  return (
    <CollapsiblePrimitive.CollapsiblePanel
      className={cn("motion-collapse", className)}
      {...props}
    />
  );
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent };

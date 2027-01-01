import { createParts } from "@ui-sdk/react/primitive";
import { cn } from "@sprocket/ui/lib/utils";
import type * as React from "react";
import { inlineEdit, type InlineEditOptions } from "../lib/inline-edit.ts";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip.tsx";

const parts = createParts(inlineEdit, { root: "span", input: "input" });

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/** A name edited where it shows. Render it in place of the name, and take it away in either callback. */
function InlineEdit({
  value,
  onCommit,
  onCancel,
  problem,
  className,
  ...props
}: InlineEditOptions & { className?: string; "aria-label"?: string }) {
  return (
    <parts.Root
      value={value}
      onCommit={onCommit}
      onCancel={onCancel}
      problem={problem}
      className="contents"
    >
      {({ problem }) => (
        // Always a tooltip, so the field isn't made again when the text goes wrong.
        <Tooltip open={!!problem}>
          {/* A tooltip makes its trigger a button, so it's on a box around the field. */}
          <TooltipTrigger render={<span />} className="flex w-full min-w-0 flex-1">
            <parts.Input
              aria-label="Name"
              onClick={stop}
              onDoubleClick={stop}
              onPointerDown={stop}
              className={cn(
                "m-0 block h-auto w-full min-w-0 flex-1 rounded-sm border-0 bg-background px-1 py-0 text-fg ring-1 ring-ring outline-none ring-inset [font:inherit] [letter-spacing:inherit] aria-invalid:ring-destructive",
                className,
              )}
              {...props}
            />
          </TooltipTrigger>
          <TooltipContent>{problem}</TooltipContent>
        </Tooltip>
      )}
    </parts.Root>
  );
}

export { InlineEdit };

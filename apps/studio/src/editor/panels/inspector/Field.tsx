import { cn } from "@sprocket/ui/lib/utils";
import { useId } from "react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { Label } from "@sprocket/ui/chrome/label";
import type { PropValue } from "../../../project/model.ts";
import { copyText } from "../../../ui/copy.ts";
import { Hint } from "../../../ui/Hint.tsx";

// Label | action | control, or label above control | action when narrow; the action column always takes its space.
// A checkbox is too small to sit alone under its label, so it stays on the label's row.
const ROW =
  "group/field has-[>div>[data-slot=checkbox]]:grid-cols-[minmax(0,1fr)_auto_1.5rem] @[240px]:has-[>div>[data-slot=checkbox]]:grid-cols-[clamp(92px,41cqw,124px)_1.5rem_minmax(0,1fr)] grid grid-cols-[minmax(0,1fr)_1.5rem] items-center gap-x-1 gap-y-1.5 @[240px]:grid-cols-[clamp(92px,41cqw,124px)_1.5rem_minmax(0,1fr)] @[240px]:gap-y-0 [&_[data-scrub-label]]:-order-2 [&_[data-scrub-label]]:col-span-2 @[240px]:[&_[data-scrub-label]]:col-span-1";

export function Field({
  label,
  doc,
  scrub,
  value,
  onReset,
  action,
  marker,
  children,
}: {
  label: string;
  doc: string;
  scrub?: boolean;
  value?: PropValue;
  onReset?: () => void;
  /** A button before the control, like Center or a reset. */
  action?: React.ReactNode;
  /** Shows a `*` after the name; gray once the game changed the value again. */
  marker?: { label: string; overwritten: boolean };
  children: (id: string, label: React.ReactNode) => React.ReactNode;
}) {
  const id = useId();
  const name = (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <Label
            htmlFor={id}
            className={cn(
              "-order-2 min-w-0 items-stretch gap-0 font-mono text-xs font-normal @[240px]:h-7",
              !scrub &&
                "col-span-2 @[240px]:col-span-1 group-has-[>div>[data-slot=checkbox]]/field:col-span-1",
            )}
          />
        }
      >
        <Hint label={doc}>
          <span className="flex shrink-0 items-center text-muted-fg">{label}</span>
        </Hint>
        {marker && (
          <Hint label={marker.label} side="top">
            <span
              className={cn(
                "ml-0.5 flex items-center",
                marker.overwritten ? "text-muted-fg" : "text-warning",
              )}
            >
              *
            </span>
          </Hint>
        )}
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem
          disabledWhy={value === undefined ? "No value to copy" : undefined}
          onClick={() => copyText(typeof value === "string" ? value : JSON.stringify(value))}
        >
          Copy Value
        </ContextMenuItem>
        <ContextMenuItem onClick={() => copyText(label)}>Copy Name</ContextMenuItem>
        {onReset && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem onClick={onReset}>Reset to Default</ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
  return (
    <div className={ROW}>
      {scrub ? (
        children(id, name)
      ) : (
        <>
          {name}
          <div className="flex min-w-0 items-center gap-1">{children(id, null)}</div>
        </>
      )}
      <div className="flex size-6 items-center justify-center @[240px]:-order-1">{action}</div>
    </div>
  );
}

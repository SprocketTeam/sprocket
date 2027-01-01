import { cn } from "@sprocket/ui/lib/utils";
import { RowListItem } from "@sprocket/ui/chrome/row-list";
import { PointerHint } from "../../../ui/Hint.tsx";

// Actions overlay the row's right edge, left of the status column, so nothing shifts when they show.
export function Row({
  id,
  onClick,
  actions,
  hint,
  label,
  children,
  inside,
}: {
  id: string;
  hint?: string;
  /** What typing in the list matches. */
  label?: string;
  onClick: () => void;
  actions?: React.ReactNode;
  children: React.ReactNode;
  inside?: boolean;
}) {
  return (
    <div
      className={cn(
        "group/file relative flex h-6 w-full items-center rounded-sm px-2 text-xs hover:bg-accent focus-within:bg-accent",
        inside && "pl-6",
      )}
    >
      <PointerHint label={hint}>
        <RowListItem
          value={id}
          label={label}
          render={<button type="button" />}
          onClick={onClick}
          className="flex h-full min-w-0 flex-1 cursor-default items-center gap-1.5 text-left outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          {children}
        </RowListItem>
      </PointerHint>
      {actions && (
        <div className="absolute inset-y-0 right-7 hidden items-center bg-accent pl-1 group-focus-within/file:flex group-hover/file:flex">
          {actions}
        </div>
      )}
    </div>
  );
}

import { cn } from "@sprocket/ui/lib/utils";
import { Chevron } from "./Chevron.tsx";
import { BOX, FOOTER, POPUP } from "./pick.ts";
import { PickRow } from "./PickRow.tsx";

/** A Dropdown or Combobox being edited. Its list opens under it while it or a node inside is selected. */
export function PickerPreview({
  box,
  options,
  value,
  placeholder,
  open,
  rows,
  footer,
  empty,
  className,
}: {
  box: React.HTMLAttributes<HTMLElement>;
  options: string[];
  value: string;
  placeholder: string;
  open: boolean;
  rows: React.ReactNode;
  footer: React.ReactNode;
  empty: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      {...box}
      className={cn(BOX, "flex items-center gap-2 py-2 pr-2.5 pl-3 text-left", className)}
    >
      <span className={cn("min-w-0 flex-1 truncate", !value && "opacity-50")}>
        {value || placeholder || " "}
      </span>
      <Chevron />
      {open && (
        <div className={cn("absolute top-full left-0 z-50 mt-1 min-w-full", POPUP)}>
          <div className="p-1 empty:hidden">
            {options.map((o) => (
              <PickRow key={o} text={o} value={o} className="pointer-events-none" />
            ))}
            {rows}
          </div>
          {empty && <div className={FOOTER}>{empty}</div>}
          {footer && <div className={FOOTER}>{footer}</div>}
        </div>
      )}
    </div>
  );
}

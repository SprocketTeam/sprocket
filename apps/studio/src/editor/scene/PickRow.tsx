import { cn } from "@sprocket/ui/lib/utils";
import { useContext } from "react";
import { IconMark } from "../../ui/IconMark.tsx";
import { PickContext, ROW } from "./pick.ts";

/** One row of an open list. `value` is what picking it takes; an action has none. */
export function PickRow({
  text,
  icon,
  value,
  disabled,
  onPicked,
  onClick,
  className,
  children,
  ...box
}: {
  text: string;
  icon?: string;
  value: string | null;
  disabled?: boolean;
  onPicked?: () => void;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "value">) {
  const list = useContext(PickContext);
  const picked = value !== null && list?.value === value;
  return (
    // The box keeps the focus and has the keys, so a row only takes the pointer.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events
    <div
      {...box}
      role="option"
      aria-selected={picked}
      aria-disabled={disabled || undefined}
      data-row=""
      onPointerMove={(e) => !disabled && list?.point(e.currentTarget)}
      onClick={(e) => {
        onClick?.(e);
        e.stopPropagation();
        if (disabled) return;
        onPicked?.();
        list?.choose(value);
      }}
      className={cn(ROW, className)}
    >
      {icon && <IconMark name={icon} size="1.15em" />}
      <span className="min-w-0 flex-1 truncate">{children ?? text}</span>
      {picked && (
        // Drawn here, because an exported page only has the icons its project uses.
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className="size-4 flex-none">
          <path d="M10 15.17l9.19-9.19 1.42 1.41L10 18l-6.36-6.36 1.41-1.42z" />
        </svg>
      )}
    </div>
  );
}

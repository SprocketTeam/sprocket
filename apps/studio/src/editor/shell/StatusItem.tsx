import { cn } from "@sprocket/ui/lib/utils";
import { Hint } from "../../ui/Hint.tsx";

/** One entry of the status bar; a button when it does something. */
export function StatusItem({
  label,
  onClick,
  className,
  children,
}: {
  label?: string;
  className?: string;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  if (!onClick)
    return (
      <Hint label={label}>
        <span className={cn("flex h-full shrink-0 items-center gap-1 px-1.5", className)}>
          {children}
        </span>
      </Hint>
    );
  return (
    <Hint label={label}>
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "flex h-full shrink-0 items-center gap-1 px-2 hover:bg-fg/10 md:px-1.5",
          className,
        )}
      >
        {children}
      </button>
    </Hint>
  );
}

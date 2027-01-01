import { RiCloseLine } from "@remixicon/react";
import { Toolbar, ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import { Hint } from "../../../ui/Hint.tsx";

/** How many rows are picked, over their list, and what can be done to all of them. */
export function SelectionBar({
  count,
  onClear,
  children,
}: {
  count: number;
  onClear: () => void;
  children: React.ReactNode;
}) {
  if (count < 2) return null;
  return (
    <Toolbar aria-label="Selection" className="h-7 shrink-0 gap-0.5 border-b px-1 text-xs">
      <SelectionButton label="Clear selection" icon={<RiCloseLine />} onClick={onClear} />
      <span className="mr-auto truncate px-1 tabular-nums">{count} selected</span>
      {children}
    </Toolbar>
  );
}

export function SelectionButton({
  label,
  icon,
  disabledWhy,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  disabledWhy?: string;
  onClick: () => void;
}) {
  return (
    <Hint label={!disabledWhy && label}>
      <ToolbarButton
        size="icon-xs"
        variant="ghost"
        aria-label={label}
        disabledWhy={disabledWhy}
        onClick={onClick}
      >
        {icon}
      </ToolbarButton>
    </Hint>
  );
}

import { RiArrowDownSLine } from "@remixicon/react";
import { ButtonGroup } from "@sprocket/ui/chrome/button-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { Toggle } from "@sprocket/ui/chrome/toggle";
import { ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import { Hint } from "./Hint.tsx";

/** A magnet that turns snapping on and off, joined to an arrow that picks the amount. It goes in a Toolbar. */
export function SnapToggle({
  on,
  onOnChange,
  amount,
  amounts,
  onAmount,
  className,
}: {
  on: boolean;
  onOnChange: (on: boolean) => void;
  amount: string;
  amounts: string[];
  /** Choosing an amount also turns snapping on. */
  onAmount: (amount: string) => void;
  className?: string;
}) {
  return (
    <ButtonGroup className={className}>
      <Hint label={on ? `Snap to ${amount}` : "Snap (off)"}>
        <Toggle
          size="sm"
          variant="outline"
          aria-label="Snap"
          pressed={on}
          onPressedChange={onOnChange}
          className="w-5 min-w-5 rounded-r-none px-0"
        >
          <Magnet />
        </Toggle>
      </Hint>
      <DropdownMenu>
        <Hint label="Snap Amount">
          <ToolbarButton
            render={<DropdownMenuTrigger />}
            variant="outline"
            size="icon-sm"
            aria-label="Snap Amount"
            className="w-4 rounded-l-none border-l-0 text-muted-fg"
          >
            <RiArrowDownSLine />
          </ToolbarButton>
        </Hint>
        <DropdownMenuContent align="end" className="w-32">
          <DropdownMenuRadioGroup value={amount} onValueChange={(v) => onAmount(String(v))}>
            {amounts.map((a) => (
              <DropdownMenuRadioItem key={a} value={a}>
                {a}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  );
}

// Remix Icon has no magnet.
function Magnet() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0z" strokeLinejoin="round" />
      <path d="M5 8h4M15 8h4" />
    </svg>
  );
}

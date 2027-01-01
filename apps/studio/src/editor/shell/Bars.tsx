import {
  RiCloseLine,
  RiLayoutBottomFill,
  RiLayoutBottomLine,
  RiLayoutLeftFill,
  RiLayoutLeftLine,
  RiLayoutRightFill,
  RiLayoutRightLine,
} from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { cn } from "@sprocket/ui/lib/utils";
import { Hint } from "../../ui/Hint.tsx";
import { leftBar } from "../sidebar/sidebar.ts";
import { bottomBar, rightBar } from "./bar.ts";

/** The close button at the end of a bar's tab strips. */
function CloseBar({ label, close }: { label: string; close: () => void }) {
  return (
    <div className="flex h-full items-center px-1">
      <Hint label={`Close ${label}`}>
        <Button variant="ghost" size="icon-sm" aria-label={`Close ${label}`} onClick={close}>
          <RiCloseLine />
        </Button>
      </Hint>
    </div>
  );
}

export function PanelActions() {
  return <CloseBar label="Panel" close={bottomBar.close} />;
}

export function SecondarySideBarActions() {
  return <CloseBar label="Secondary Side Bar" close={rightBar.close} />;
}

export function BarWatermark() {
  return (
    <div className="flex size-full items-center justify-center p-4 text-center text-xs text-muted-fg">
      Drag a tab here
    </div>
  );
}

/** VS Code's layout buttons: open or close each bar around the editor area. */
export function LayoutToggles() {
  const left = leftBar.useBar();
  const bottom = bottomBar.useBar();
  const right = rightBar.useBar();
  const toggles = [
    {
      label: "Primary Side Bar",
      open: left.open,
      toggle: leftBar.toggle,
      On: RiLayoutLeftFill,
      Off: RiLayoutLeftLine,
    },
    {
      label: "Panel",
      open: bottom.open,
      toggle: bottomBar.toggle,
      On: RiLayoutBottomFill,
      Off: RiLayoutBottomLine,
    },
    {
      label: "Secondary Side Bar",
      open: right.open,
      toggle: rightBar.toggle,
      On: RiLayoutRightFill,
      Off: RiLayoutRightLine,
    },
  ];
  return (
    <div className="flex items-center">
      {toggles.map(({ label, open, toggle, On, Off }) => (
        <Hint key={label} label={`${open ? "Hide" : "Show"} ${label}`}>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            aria-pressed={open}
            onClick={toggle}
            className={cn("text-muted-fg", open && "text-fg")}
          >
            {open ? <On /> : <Off />}
          </Button>
        </Hint>
      ))}
    </div>
  );
}

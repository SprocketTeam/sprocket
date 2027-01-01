import { useEffect, useState } from "react";
import { RiCloseLine } from "@remixicon/react";
import type { IDockviewHeaderActionsProps } from "dockview-react";
import { Button } from "@sprocket/ui/chrome/button";
import { Hint } from "../../../ui/Hint.tsx";

/** A floating window's close button, before its tabs; the strip after them moves the window. */
export function FloatClose({ group }: IDockviewHeaderActionsProps) {
  const [floating, setFloating] = useState(() => group.api.location.type === "floating");
  useEffect(() => {
    const sync = () => setFloating(group.api.location.type === "floating");
    sync();
    const sub = group.api.onDidLocationChange(sync);
    return () => sub.dispose();
  }, [group]);
  if (!floating) return null;
  return (
    <div className="flex h-full items-center px-1">
      <Hint label="Close Window">
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Close Window"
          className="text-muted-fg"
          onClick={() => {
            for (const panel of group.panels.slice()) panel.api.close();
          }}
        >
          <RiCloseLine />
        </Button>
      </Hint>
    </div>
  );
}

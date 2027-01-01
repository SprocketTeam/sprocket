import { RiMoreLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { Hint } from "../../../ui/Hint.tsx";

/** Opens its row's right-click menu. The row is a `group` in a ContextMenu. */
export function MoreButton() {
  return (
    <Hint label="More options">
      <Button
        size="icon-xs"
        variant="ghost"
        tabIndex={-1}
        aria-label="More options"
        aria-haspopup="menu"
        onClick={(e) => {
          e.stopPropagation();
          const box = e.currentTarget.getBoundingClientRect();
          e.currentTarget.dispatchEvent(
            new MouseEvent("contextmenu", {
              bubbles: true,
              cancelable: true,
              clientX: box.left,
              clientY: box.bottom,
              button: 2,
            }),
          );
        }}
        onDoubleClick={(e) => e.stopPropagation()}
        className="size-5 text-muted-fg opacity-0 group-hover:opacity-100 hover:text-fg focus-visible:opacity-100"
      >
        <RiMoreLine className="size-3.5" />
      </Button>
    </Hint>
  );
}

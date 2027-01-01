import { useCallback, useRef, useState } from "react";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { setSetting, useSetting } from "../../settings.ts";

/** The right-click menu of a minimap; `show` opens it at a screen point, and `menu` goes in the view's JSX. */
export function useMinimapMenu(view: "blocks" | "code") {
  const trigger = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const minimap = useSetting("canvas.minimap");
  const show = useCallback((x: number, y: number) => {
    trigger.current?.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
        button: 2,
      }),
    );
  }, []);
  const menu = (
    <ContextMenu open={open} onOpenChange={setOpen}>
      <ContextMenuTrigger
        render={<div ref={trigger} className="pointer-events-none fixed top-0 left-0 size-0" />}
      />
      <ContextMenuContent>
        <ContextMenuCheckboxItem
          checked={minimap[view]}
          onCheckedChange={(checked) =>
            setSetting("canvas.minimap", { ...minimap, [view]: checked })
          }
        >
          Minimap
        </ContextMenuCheckboxItem>
      </ContextMenuContent>
    </ContextMenu>
  );
  return { show, menu };
}

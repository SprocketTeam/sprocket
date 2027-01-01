import { useEffect } from "react";
import { PALETTE_COMMANDS } from "../editor/shell/commandPalette.ts";
import { buildMenu } from "./menuModel.ts";
import { onMenuAction, syncNativeMenu } from "./nativeMenu.ts";
import { textFocused } from "./textFocus.ts";
import { useMenuContext } from "./useMenuContext.ts";

// `when` reads state React doesn't see (block selection, focus), so clicks and keys recheck it.
const RECHECK = ["focusin", "focusout", "pointerup", "keyup", "selectionchange"] as const;

/** Mirrors the command registry into the macOS menubar. Renders nothing. */
export function NativeMenubar({ onOpenPalette }: { onOpenPalette: (query: string) => void }) {
  const base = useMenuContext(() => onOpenPalette(PALETTE_COMMANDS));

  useEffect(() => {
    const refresh = () =>
      syncNativeMenu(buildMenu({ ...base, textFocus: textFocused() }, { platform: "mac" }));
    refresh();
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refresh);
    };
    for (const type of RECHECK) document.addEventListener(type, schedule, true);
    onMenuAction(schedule);
    return () => {
      onMenuAction(null);
      cancelAnimationFrame(frame);
      for (const type of RECHECK) document.removeEventListener(type, schedule, true);
    };
  });

  return null;
}

import { useSyncExternalStore } from "react";
import { usePopupPresentation } from "../lib/portal.ts";

// What ui-sdk's presentation="auto" asks for.
const PHONE = "(max-width: 640px) and (pointer: coarse)";

// Kept, because a browser may drop a query that nothing holds, with its listeners.
let kept: MediaQueryList | undefined;
const query = () => (kept ??= typeof matchMedia === "function" ? matchMedia(PHONE) : undefined);

function subscribe(listener: () => void) {
  const media = query();
  media?.addEventListener("change", listener);
  return () => media?.removeEventListener("change", listener);
}

/** Whether menus are sheets here: a small touch screen, where the app asks for them. */
export function useSheetMenus() {
  const phone = useSyncExternalStore(
    subscribe,
    () => !!query()?.matches,
    () => false,
  );
  return usePopupPresentation() === "auto" && phone;
}

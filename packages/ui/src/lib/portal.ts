import { createContext, useContext, useSyncExternalStore } from "react";

/** Where menus, tooltips and dialogs open: the body of the window their trigger is in. */
export const PortalContainer = createContext<HTMLElement | undefined>(undefined);

export const usePortalContainer = () => useContext(PortalContainer);

const never = () => () => {};

/** The body, not beside the trigger, so popups don't take its text styles or match its siblings' selectors. */
export function usePopupContainer() {
  const own = usePortalContainer();
  const client = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return own ?? (client ? document.body : undefined);
}

/** How menus and selects show: beside their button, or with "auto", as a sheet on small touch screens. */
export const PopupPresentation = createContext<"popover" | "auto">("popover");

export const usePopupPresentation = () => useContext(PopupPresentation);

import { useSidebar } from "fumadocs-ui/components/sidebar/base";
import { useEffect } from "react";

/** Cmd/Ctrl+Alt+S shows and hides the sidebar, as in the site's dashboard. */
export function SidebarShortcut() {
  const { mode, setOpen, setCollapsed } = useSidebar();
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      // Option changes what S types on a Mac, so this looks at the key itself.
      if (event.code !== "KeyS" || !event.altKey || event.shiftKey) return;
      if (!event.metaKey && !event.ctrlKey) return;
      event.preventDefault();
      (mode === "drawer" ? setOpen : setCollapsed)((on) => !on);
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [mode, setOpen, setCollapsed]);
  return null;
}

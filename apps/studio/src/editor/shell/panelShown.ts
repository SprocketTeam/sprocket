import type { DockviewPanelApi } from "dockview-react";
import { useEffect, useState } from "react";

/** Whether a dock panel's tab is the one showing in its group, so hidden panels can stop drawing. */
export function usePanelShown(api: DockviewPanelApi | undefined): boolean {
  const [shown, setShown] = useState(api?.isVisible ?? true);
  useEffect(() => {
    if (!api) return;
    setShown(api.isVisible);
    const listener = api.onDidVisibilityChange((e) => setShown(e.isVisible));
    return () => listener.dispose();
  }, [api]);
  return shown;
}

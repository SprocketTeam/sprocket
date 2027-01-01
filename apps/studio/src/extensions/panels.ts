import type { PanelView } from "@sprocket/lang";
import { useSyncExternalStore } from "react";
import { emit } from "../listeners.ts";

const key = (extension: string, panel: string) => `${extension}\u0000${panel}`;
const listeners = new Set<() => void>();
let views: Record<string, PanelView> = {};

export function setPanelView(extension: string, panel: string, view: PanelView) {
  views = { ...views, [key(extension, panel)]: view };
  emit(listeners);
}

export function clearPanelViews(extension: string) {
  views = Object.fromEntries(
    Object.entries(views).filter(([k]) => !k.startsWith(`${extension}\u0000`)),
  );
  emit(listeners);
}

export function usePanelView(extension: string, panel: string): PanelView | undefined {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => views[key(extension, panel)],
    () => undefined,
  );
}

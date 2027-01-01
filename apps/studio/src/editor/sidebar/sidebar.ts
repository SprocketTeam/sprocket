import { useSyncExternalStore } from "react";
import { createBar, type BarHandle, type BarState } from "../shell/bar.ts";

import type { SideView } from "@sprocket/lang";

export type { SideView };
/** The studio's side views, and an extension's `activity` panel as `ext:<extension>:<panel>`. */
export type SidebarView = SideView | `ext:${string}`;
export type SidebarHandle = BarHandle;
export type SidebarState = BarState<SidebarView>;

export const leftBar = createBar<SidebarView>("left", { view: "explorer", open: true, width: 240 });

export const startSidebar = leftBar.start;
export const attachSidebar = leftBar.attach;
export const sidebarResized = leftBar.resized;
export const sidebarDragged = leftBar.dragged;
export const toggleSideView = leftBar.toggleView;
export const toggleSidebar = leftBar.toggle;
export const closeSidebar = leftBar.close;
export const resetSidebar = leftBar.reset;
export const resetSidebarSize = leftBar.resetSize;
export const showSidebar = leftBar.show;
export const getSidebar = leftBar.get;
export const savedSidebar = leftBar.saved;
export const applySidebar = leftBar.apply;
export const useSidebar = leftBar.useBar;

// Phones show the side bar over the editor at full width, or beside it when dragged narrower.
export const overlaySidebar: BarHandle = {
  collapse: () => leftBar.resized(0),
  expand: () => leftBar.resized(1),
  resize: () => {},
  getSize: () => ({ inPixels: leftBar.get().open ? 1 : 0 }),
};

/** The phone side bar's width as a percent of the editor area; 100 covers it. */
let phoneWidth: number = import.meta.hot?.data.phoneWidth ?? 100;
const phoneListeners = new Set<() => void>();
import.meta.hot?.dispose((data) => {
  data.phoneWidth = phoneWidth;
});

export const getPhoneSidebarWidth = () => phoneWidth;
export function setPhoneSidebarWidth(width: number) {
  phoneWidth = width;
  for (const l of phoneListeners) l();
}
export function usePhoneSidebarWidth() {
  return useSyncExternalStore(
    (l) => {
      phoneListeners.add(l);
      return () => phoneListeners.delete(l);
    },
    getPhoneSidebarWidth,
    () => 100,
  );
}

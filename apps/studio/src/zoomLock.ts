import { getSetting, onSettingsChange } from "./settings.ts";

export const VIEWPORT = {
  locked: "width=device-width, initial-scale=1, maximum-scale=1",
  noPinch: "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no",
  free: "width=device-width, initial-scale=1",
};

// iOS ignores user-scalable=no, so pinching the page is stopped here instead.
const stopPinch = (event: Event) => {
  if (getSetting("browser.preventZoom").pinch) event.preventDefault();
};

// Only iOS zooms in on a small input, and there `maximum-scale` stops that and still allows a pinch. Android would lose the pinch.
const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

// The viewport tag is outside React's tree after hydration, so this edits it directly.
export function applyZoomLock() {
  const { doubleTap, inputFocus, pinch } = getSetting("browser.preventZoom");
  const root = document.documentElement;
  if (doubleTap) delete root.dataset.zoomable;
  else root.dataset.zoomable = "";
  document
    .querySelector('meta[name="viewport"]')
    ?.setAttribute(
      "content",
      pinch ? VIEWPORT.noPinch : inputFocus && isIos() ? VIEWPORT.locked : VIEWPORT.free,
    );
}

if (typeof window !== "undefined") {
  let applied: string | undefined;
  const sync = () => {
    const next = JSON.stringify(getSetting("browser.preventZoom"));
    if (next === applied) return;
    applied = next;
    applyZoomLock();
  };
  onSettingsChange(sync);
  document.addEventListener("gesturestart", stopPinch);
  // The root's head isn't rendered yet when this module loads.
  addEventListener("DOMContentLoaded", sync, { once: true });
  if (document.readyState !== "loading") sync();
}

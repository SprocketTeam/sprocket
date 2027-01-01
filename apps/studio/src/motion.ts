import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { applyReduceMotion } from "./prefs.ts";
import { getSetting, onSettingsChange, setSetting, useSetting } from "./settings.ts";

const SYSTEM = "(prefers-reduced-motion: reduce)";

// The one place that asks the system; everything else reads motionReduced() or [data-motion].
const systemReduces = () => typeof matchMedia === "function" && matchMedia(SYSTEM).matches;

/** Reduce Motion, or the system's preference unless Always Animate overrides it. */
export function motionReduced() {
  if (getSetting("accessibility.reduceMotion")) return true;
  return systemReduces() && !getSetting("accessibility.forceMotion");
}

function subscribe(listener: () => void) {
  const query = matchMedia(SYSTEM);
  query.addEventListener("change", listener);
  const off = onSettingsChange(listener);
  return () => {
    query.removeEventListener("change", listener);
    off();
  };
}

export function useMotionReduced(): boolean {
  return useSyncExternalStore(subscribe, motionReduced, () => false);
}

export function applyMotion() {
  applyReduceMotion(motionReduced());
  const root = document.documentElement;
  if (getSetting("accessibility.instantHighlights")) root.dataset.highlights = "instant";
  else delete root.dataset.highlights;
}

if (typeof window !== "undefined") {
  const read = () => `${motionReduced()}${getSetting("accessibility.instantHighlights")}`;
  let applied = read();
  const off = subscribe(() => {
    if (applied === read()) return;
    applied = read();
    applyMotion();
  });
  import.meta.hot?.dispose(off);
}

/** Cross-fades the whole page into what `change` draws, unless motion is reduced. */
export function fadeChange(change: () => void) {
  if (motionReduced() || !document.startViewTransition || document.hidden) return change();
  const transition = document.startViewTransition(async () => {
    flushSync(change);
    // Rendering is paused until this resolves, so rAF would stall until the 4s timeout.
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  // A tab hidden mid-fade aborts it; the change itself still happens.
  transition.ready.catch(() => {});
  transition.finished.catch(() => {});
}

export function setReduceMotion(value: boolean) {
  setSetting("accessibility.reduceMotion", value);
}

/** The Reduce Motion setting itself; useMotionReduced() says whether things animate. */
export function useReduceMotion(): boolean {
  return useSetting("accessibility.reduceMotion");
}

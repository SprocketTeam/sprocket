import { useSyncExternalStore } from "react";

const QUERY = "(max-width: 767px)";

export function isMobileViewport() {
  return typeof matchMedia !== "undefined" && matchMedia(QUERY).matches;
}

/** Hears the window become phone-sized, or stop being. */
export function onMobileChange(listener: () => void) {
  const query = matchMedia(QUERY);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

export function useMobile() {
  return useSyncExternalStore(onMobileChange, isMobileViewport, () => false);
}

const COMPACT = "(max-width: 1350px)";

export function isCompactViewport() {
  return typeof matchMedia !== "undefined" && matchMedia(COMPACT).matches;
}

function subscribeCompact(listener: () => void) {
  const query = matchMedia(COMPACT);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

/** Phones and tablets. */
export function useCompact() {
  return useSyncExternalStore(subscribeCompact, isCompactViewport, () => false);
}

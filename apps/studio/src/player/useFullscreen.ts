import { useSyncExternalStore } from "react";

const onFullscreen = (listener: () => void) => {
  document.addEventListener("fullscreenchange", listener);
  return () => document.removeEventListener("fullscreenchange", listener);
};

export const useFullscreen = () =>
  useSyncExternalStore(onFullscreen, () => !!document.fullscreenElement);

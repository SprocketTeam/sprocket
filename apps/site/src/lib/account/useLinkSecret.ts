import { useSyncExternalStore } from "react";

const listen = (changed: () => void) => {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
};

/** The secret after `#` in an emailed link, which browsers never send. Undefined while the page loads. */
export const useLinkSecret = () =>
  useSyncExternalStore(
    listen,
    () => location.hash.slice(1),
    () => undefined,
  );

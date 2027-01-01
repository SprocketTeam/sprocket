import { useEffect, useState } from "react";

/** True once the page finished loading and the browser has a moment, for parts that can come last. */
export function useIdle() {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    // Safari has no requestIdleCallback.
    const wait = window.requestIdleCallback ?? ((then: () => void) => setTimeout(then, 200));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    let id: number | undefined;
    const soon = () => {
      id = wait(() => setIdle(true));
    };
    if (document.readyState === "complete") soon();
    else window.addEventListener("load", soon, { once: true });
    return () => {
      window.removeEventListener("load", soon);
      if (id !== undefined) cancel(id);
    };
  }, []);
  return idle;
}

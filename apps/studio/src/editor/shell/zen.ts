import { createRequest } from "../../extensions/requests.ts";
import { leftBar } from "../sidebar/sidebar.ts";
import { bottomBar, rightBar } from "./bar.ts";
import { notify } from "./notifications.ts";

/** Whether Zen Mode hides everything around the editor area. */
export const zen = createRequest(Boolean(import.meta.hot?.data.zen));
import.meta.hot?.dispose((data) => {
  data.zen = zen.get();
});

const BARS = [leftBar, bottomBar, rightBar];
const ESCAPES_MS = 600;

export function setZen(on: boolean) {
  if (on === zen.get()) return;
  zen.set(on);
  for (const bar of BARS) {
    if (on) bar.hold();
    else bar.release();
  }
  if (on) notify({ title: "Zen Mode", detail: "Press Esc twice to exit." });
}

const popupOpen = () =>
  !!document.querySelector(
    ":is([role=dialog], [role=alertdialog], [role=menu]):not([data-slot^=toast])",
  );

/** Leaves Zen Mode on two presses of Escape that nothing else used. */
export function watchZenKeys() {
  let last = -Infinity;
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !zen.get() || e.repeat || e.defaultPrevented || popupOpen()) {
      last = -Infinity;
      return;
    }
    if (e.timeStamp - last < ESCAPES_MS) setZen(false);
    last = e.timeStamp;
  };
  window.addEventListener("keydown", onKeyDown);
  return () => window.removeEventListener("keydown", onKeyDown);
}

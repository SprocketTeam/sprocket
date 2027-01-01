import { hideAllToasts } from "./notifications.ts";

export function hideToastsNow() {
  document.body.setAttribute("data-toasts-instant", "");
  hideAllToasts();
  requestAnimationFrame(() =>
    requestAnimationFrame(() => document.body.removeAttribute("data-toasts-instant")),
  );
}

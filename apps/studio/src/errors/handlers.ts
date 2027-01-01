import { notify } from "../editor/shell/notifications.ts";
import { createRequest } from "../extensions/requests.ts";
import type { Caught } from "./ErrorFallback.tsx";
import { isLoadFailure } from "./loadFailure.ts";
import { protectWork } from "./protect.ts";
import { errorParts } from "./report.ts";

export const reportRequest = createRequest<Caught | null>(null);

function ignored(error: unknown, message: string) {
  if (message.includes("ResizeObserver loop")) return true;
  // A cross-origin script hides its error; there's nothing useful to report.
  if (message === "Script error." && typeof error === "string") return true;
  if (!(error instanceof DOMException)) return false;
  // The router never awaits its view transitions' ready promise, which rejects when one is skipped (say, in a hidden window).
  if (error.name === "InvalidStateError" && /view transition/i.test(message)) return true;
  return error.name === "AbortError";
}

let last = { message: "", time: 0 };

export function handleError(error: unknown, where?: string) {
  const { message } = errorParts(error);
  if (ignored(error, message)) return;
  protectWork(where ? `${where} failed` : "Uncaught error");
  const now = Date.now();
  if (message === last.message && now - last.time < 5000) return;
  last = { message, time: now };
  if (isLoadFailure(error)) {
    notify({
      title: "Couldn't load part of Sprocket",
      detail: "Check your connection, then reload.",
      kind: "error",
      source: where,
      actions: [{ label: "Reload", run: () => location.reload() }],
    });
    return;
  }
  const caught: Caught = { error, where, time: now };
  // Crashes show their own fallback; these left the editor running, so they wait in the tray.
  notify({
    silent: true,
    title: "Something went wrong",
    detail: message,
    kind: "error",
    source: where,
    actions: [{ label: "Report", run: () => reportRequest.set(caught) }],
  });
}

let installed: (() => void) | null = null;

export function installErrorHandlers() {
  if (installed) return;
  const onError = (event: ErrorEvent) => handleError(event.error ?? event.message);
  const onRejection = (event: PromiseRejectionEvent) => handleError(event.reason);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  installed = () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
    installed = null;
  };
}

import.meta.hot?.dispose(() => installed?.());

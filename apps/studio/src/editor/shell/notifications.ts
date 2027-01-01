import type { NotificationKind } from "@sprocket/lang";
import { createToaster } from "@sprocket/ui/chrome/toast";
import { useSyncExternalStore } from "react";
import { emit } from "../../listeners.ts";
import { createRequest } from "../../extensions/requests.ts";
import { getSetting } from "../../settings.ts";

export interface Notification {
  id: number;
  title: string;
  detail?: string;
  kind: NotificationKind;
  source?: string;
  time: number;
  read: boolean;
  /** Showing as a pop-up as well as in the tray. */
  toast: boolean;
  actions?: NotificationAction[];
}

export interface NotificationAction {
  label: string;
  run: () => void;
}

export type NotifyInput = Pick<Notification, "title" | "detail" | "source" | "actions"> & {
  kind?: NotificationKind;
  /** Straight to the tray, with no pop-up. */
  silent?: boolean;
};

const MAX = 50;
const SHOW_MS = 5000;

/** What a pop-up carries for the ToastStack to draw. */
export interface ToastDetails {
  kind: NotificationKind;
  actions?: NotificationAction[];
  /** Not in the tray, so closing it only closes it. */
  passing?: boolean;
}

/** The pop-ups, which the ToastStack shows. */
export const toasts = createToaster();
const listeners = new Set<() => void>();
let items: Notification[] = [];
let nextId = 1;

function commit(next: Notification[]) {
  items = next;
  emit(listeners);
}

export function notify({ title, detail, kind = "info", source, actions, silent }: NotifyInput) {
  const id = nextId++;
  const popup = !silent && getSetting("notifications.popups");
  commit(
    [
      {
        id,
        title,
        detail,
        kind,
        source,
        actions,
        time: Date.now(),
        read: false,
        toast: popup,
      },
      ...items,
    ].slice(0, MAX),
  );
  if (popup)
    toasts({
      id: String(id),
      title,
      description: detail,
      type: kind,
      priority: kind === "error" ? "assertive" : "polite",
      duration: isSticky({ kind, actions }) ? Infinity : SHOW_MS,
      data: { kind, actions } satisfies ToastDetails,
      onDismiss: () => markHidden(id),
    });
  return id;
}

const UNDO_MS = 8000;

/** Says what was just done, with an Undo button, until it's too late for it. It never goes to the tray. */
export function offerUndo({
  title,
  detail,
  undo,
  until,
}: {
  title: string;
  detail?: string;
  undo: () => void;
  /** Calls `done` when the button would undo something else, and returns how to stop watching. */
  until?: (done: () => void) => () => void;
}) {
  const id = `undo-${nextId++}`;
  lastUndo?.();
  const stop = until?.(() => toasts.dismiss(id));
  lastUndo = () => toasts.dismiss(id);
  toasts({
    id,
    title,
    description: detail,
    duration: UNDO_MS,
    data: {
      kind: "info",
      passing: true,
      actions: [{ label: "Undo", run: undo }],
    } satisfies ToastDetails,
    onDismiss: stop,
  });
}
let lastUndo: (() => void) | undefined;

export type Failure = Pick<NotifyInput, "title" | "detail" | "actions">;
export const failures = createRequest<Failure[]>([]);

/** For something the person just did that didn't work: a dialog, and a copy in the tray. */
export function showError(failure: Failure) {
  notify({ ...failure, kind: "error", silent: true });
  const same = failures.get().some((f) => f.title === failure.title && f.detail === failure.detail);
  if (!same) failures.set([...failures.get(), failure]);
}

export const closeError = () => failures.set(failures.get().slice(1));

export const dismiss = (id: number) => {
  toasts.dismiss(String(id));
  commit(items.filter((n) => n.id !== id));
};

/** Errors and ones with actions stay up until someone handles them. */
export const isSticky = (n: Pick<Notification, "kind" | "actions">) =>
  n.kind === "error" || Boolean(n.actions?.length);

function markHidden(id: number) {
  if (items.some((n) => n.id === id && n.toast))
    commit(items.map((n) => (n.id === id ? { ...n, toast: false } : n)));
}

export const hideToast = (id: number) => toasts.dismiss(String(id));

export const hideAllToasts = () => {
  for (const n of items) if (n.toast) toasts.dismiss(String(n.id));
};

export const clearNotifications = () => {
  hideAllToasts();
  commit([]);
};

export const markAllRead = () => {
  if (items.some((n) => !n.read)) commit(items.map((n) => (n.read ? n : { ...n, read: true })));
};

export function useNotifications() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => items,
    () => items,
  );
}

export interface RunIssue {
  kind: "check" | "runtime";
  source: string;
  message: string;
  more: number;
  at?: { scriptId: string; blockId: string };
}

// What went wrong with the latest Run; the preview banner and Run button read it.
export const runIssue = createRequest<RunIssue | null>(null);

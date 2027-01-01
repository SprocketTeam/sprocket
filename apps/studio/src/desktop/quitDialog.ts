import {
  allowLeaving,
  asksBeforeClosing,
  confirmLeave,
  leaveRequest,
  wouldLoseWork,
} from "../editor/projects/leave.ts";
import { isDesktop } from "./platform.ts";
import { closeRequest, confirmUnsavedTabs, unsavedTab } from "../editor/shell/closeGuard.ts";
import { stopThen } from "../editor/scene/runner.ts";
import { playChangesOffer } from "../editor/scene/playChanges.ts";
import { skipsLeavePrompt } from "../devtools/keepWork.ts";

// Closing the window (the close button, Quit, Cmd+Q) asks first when work would be lost. A browser tab can only show
// the browser's own prompt.
export function guardQuit() {
  if (!isDesktop()) {
    // A tab's unapplied changes live only in the page, so they ask even in development.
    const onUnload = (e: BeforeUnloadEvent) => {
      if (import.meta.env.DEV && skipsLeavePrompt()) return;
      if (unsavedTab() || (!import.meta.env.DEV && (asksBeforeClosing() || wouldLoseWork())))
        e.preventDefault();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }
  const offs: (() => void)[] = [];
  let stopped = false;
  void Promise.all([import("@tauri-apps/api/window"), import("@tauri-apps/api/event")]).then(
    async ([{ getCurrentWindow }, { listen }]) => {
      const added = await Promise.all([
        getCurrentWindow().onCloseRequested((e) => {
          e.preventDefault();
          askToQuit();
        }),
        // Quit from the Dock or at log out, which macOS asks the app about first.
        listen("quit-requested", askToQuit),
      ]);
      if (stopped) added.forEach((off) => off());
      else offs.push(...added);
    },
  );
  return () => {
    stopped = true;
    offs.forEach((off) => off());
  };
}

// Stops the game first, so its Keep question comes before any about unsaved work.
function askToQuit() {
  if (playChangesOffer.get() || closeRequest.get() || leaveRequest.get()) return;
  try {
    stopThen(() =>
      confirmUnsavedTabs(() => confirmLeave({ verb: "Quit", proceed: () => void quit() })),
    );
  } catch (error) {
    console.error("Couldn't check for unsaved work", error);
    void quit();
  }
}

async function quit() {
  allowLeaving();
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("quit_app");
}

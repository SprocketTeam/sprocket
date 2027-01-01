export type DesktopOs = "mac" | "windows" | "linux";

// Tauri sets this global; checking it here keeps @tauri-apps/api out of the web bundle.
export function isDesktop(): boolean {
  return typeof globalThis !== "undefined" && !!(globalThis as { isTauri?: boolean }).isTauri;
}

// Lets styles adjust for the desktop app's WebKit (see motion.css).
if (typeof document !== "undefined" && isDesktop()) document.documentElement.dataset.desktop = "";

export function desktopOs(): DesktopOs | null {
  if (!isDesktop()) return null;
  const agent = navigator.userAgent;
  if (/Mac/i.test(agent)) return "mac";
  if (/Windows/i.test(agent)) return "windows";
  return "linux";
}

// WebKit has no EyeDropper; the app samples the screen natively (macOS's sampler, or its own overlay on Windows and Linux).
if (typeof window !== "undefined" && isDesktop() && !("EyeDropper" in window)) {
  (window as { EyeDropper?: unknown }).EyeDropper = class {
    async open() {
      const { invoke } = await import("@tauri-apps/api/core");
      const sRGBHex = await invoke<string | null>("sample_screen_color");
      if (!sRGBHex) throw new DOMException("Cancelled", "AbortError");
      return { sRGBHex };
    }
  };
}

/** Picks keys a browser keeps for itself (Cmd+W, Cmd+T, Cmd+N) only where the page can have them. */
export const desktopKeys = <T>(desktop: T[], web: T[]): T[] => (isDesktop() ? desktop : web);

/** Shows the desktop window, which stays hidden until the page has drawn its first frames. */
export function windowReady() {
  if (!isDesktop()) return;
  requestAnimationFrame(() =>
    requestAnimationFrame(
      () => void import("@tauri-apps/api/core").then(({ invoke }) => invoke("studio_ready")),
    ),
  );
}

export async function closeWindow() {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().close();
}

interface Hold {
  exits: Set<() => void>;
  entered: boolean;
  /** False when the window was already fullscreen by the user's choice, so it stays that way after. */
  owns: boolean;
  unlisten?: () => void;
  timer?: ReturnType<typeof setTimeout>;
}

let hold: Hold | null = null;
// Window calls go one after another, so a quick leave can't overtake the enter it follows.
let queue: Promise<unknown> = Promise.resolve();
const inOrder = (job: () => Promise<void>) =>
  (queue = queue.then(job).catch((error) => console.error("Fullscreen failed", error)));

async function currentWindow() {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  return getCurrentWindow();
}

const RELEASE_DELAY = 150;
const SETTLE_DELAY = 400;

/** The desktop window's own fullscreen (WebKit's element fullscreen needs a gesture the runner can't keep). Calls `onExit` when the window leaves fullscreen some other way, and returns a function that lets go: the window leaves fullscreen unless something takes hold again within a moment, as a remounting runner does. */
export function windowFullscreen(onExit: () => void): () => void {
  let current = hold;
  if (current) {
    clearTimeout(current.timer);
    current.timer = undefined;
  } else {
    const mine: Hold = { exits: new Set(), entered: false, owns: false };
    current = hold = mine;
    void inOrder(async () => {
      const win = await currentWindow();
      mine.owns = !(await win.isFullscreen());
      if (mine.owns) await win.setFullscreen(true);
      // A resize while entering reads as fullscreen at once; only a settled, lasting exit counts.
      let settle: ReturnType<typeof setTimeout> | undefined;
      const unlisten = await win.onResized(() => {
        clearTimeout(settle);
        settle = setTimeout(async () => {
          if (hold !== mine) return;
          if (await win.isFullscreen()) mine.entered = true;
          else if (mine.entered) {
            mine.entered = false;
            for (const exit of mine.exits) exit();
          }
        }, SETTLE_DELAY);
      });
      mine.unlisten = () => {
        clearTimeout(settle);
        unlisten();
      };
      mine.entered = await win.isFullscreen();
    });
  }
  const mine = current;
  mine.exits.add(onExit);
  return () => {
    mine.exits.delete(onExit);
    if (mine.exits.size > 0 || hold !== mine) return;
    mine.timer = setTimeout(() => {
      if (hold === mine) hold = null;
      void inOrder(async () => {
        mine.unlisten?.();
        if (mine.owns) await (await currentWindow()).setFullscreen(false);
      });
    }, RELEASE_DELAY);
  };
}

/** Takes the desktop window in or out of fullscreen, for View > Full Screen on Windows and Linux. */
export function toggleWindowFullscreen() {
  return inOrder(async () => {
    const win = await currentWindow();
    await win.setFullscreen(!(await win.isFullscreen()));
  });
}

/** macOS has a system menubar, so the in-page one is hidden there. */
export const usesNativeMenubar = () => desktopOs() === "mac";

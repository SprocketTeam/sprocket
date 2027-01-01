import { invoke } from "@tauri-apps/api/core";
import type { Menu } from "@tauri-apps/api/menu";

// Every system menu the page shows goes through here: one at a time, never while a mouse button
// is down, and none left open once the page reloads or the studio switches workspace.

type Api = typeof import("@tauri-apps/api/menu");
type Closable = { close: () => Promise<void> };

let previous: Closable[] = [];
let showing = false;
let generation = 0;
let buttons = 0;

const TRACKED = ["pointerdown", "mousedown", "pointerup", "mouseup"] as const;
const track = (e: MouseEvent) => {
  buttons = e.buttons;
};

// A menu shown mid-press swallows the page's mouseup and leaves it thinking the button is held.
function released(): Promise<boolean> {
  if (buttons === 0) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      clearTimeout(timer);
      window.removeEventListener("mouseup", up, true);
      window.removeEventListener("pointerup", up, true);
      resolve(ok);
    };
    const up = (e: MouseEvent) => {
      if (e.buttons === 0) done(true);
    };
    const timer = setTimeout(() => done(false), 5000);
    window.addEventListener("mouseup", up, true);
    window.addEventListener("pointerup", up, true);
  });
}

/**
 * Builds a menu with `make` (pushing each part it creates into `made`) and shows it at a point in
 * the page. "skipped" when another is up, a button is still down or the page moved on; "failed"
 * only when the system can't show menus at all, so the page shows its own instead.
 */
export async function showSystemMenu(
  make: (api: Api, made: Closable[]) => Promise<Menu>,
  at: { x: number; y: number },
): Promise<"shown" | "skipped" | "failed"> {
  if (showing) return "skipped";
  showing = true;
  const asked = generation;
  try {
    if (!(await released())) return "skipped";
    const api = await import("@tauri-apps/api/menu");
    // Closed on the next popup: an item's action arrives after its menu closes, and on Linux
    // `popup` returns while the menu is still open.
    const stale = previous;
    const made: Closable[] = [];
    previous = made;
    await Promise.all(stale.map((part) => part.close().catch(() => {})));
    if (asked !== generation) return "skipped";
    const menu = await make(api, made);
    made.push(menu);
    if (asked !== generation) return "skipped";
    // False when the app turned it down for the moment (a press, another menu), as fast clicks do.
    const shown = await invoke<boolean>("popup_menu", { rid: menu.rid, x: at.x, y: at.y });
    return shown ? "shown" : "skipped";
  } catch (error) {
    console.error("Failed to show the menu", error);
    return "failed";
  } finally {
    showing = false;
  }
}

/** Dismisses any open system menu and drops any that's on its way. */
export function closeSystemMenus() {
  generation++;
  void invoke("close_menus").catch(() => {});
}

export function installMenuGuards() {
  for (const type of TRACKED) window.addEventListener(type, track, true);
  window.addEventListener("pagehide", closeSystemMenus);
  return () => {
    for (const type of TRACKED) window.removeEventListener(type, track, true);
    window.removeEventListener("pagehide", closeSystemMenus);
    closeSystemMenus();
  };
}

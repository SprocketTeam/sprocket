import { keybindingPlatform, matchesKeys, type KeybindingPlatform } from "@sprocket/lang";
import { useEffect } from "react";
import { isTextField } from "../../desktop/textFocus.ts";
import { keysLabel } from "../../shortcuts.ts";
import { showStatusNote } from "./statusNote.ts";
import { useSetting } from "../../settings.ts";
import { confirmLeave, reloadPage, wouldLoseWork } from "../projects/leave.ts";

export type NavAction = "Back" | "Forward";

export interface NavShortcut {
  keys: string;
  action: NavAction;
  /** It also moves the cursor in text, where the browser doesn't navigate with it. */
  inText?: boolean;
  /** Old browsers only; prevented without a note. */
  quiet?: boolean;
}

// Only shortcuts a page can cancel. Closing, opening and switching tabs or windows never reach
// the page in a browser; the leave prompt covers those.
export function navShortcuts(platform: KeybindingPlatform): NavShortcut[] {
  const legacyBack: NavShortcut = {
    keys: "Backspace",
    action: "Back",
    inText: true,
    quiet: true,
  };
  if (platform === "mac")
    return [
      { keys: "Meta+[", action: "Back" },
      { keys: "Meta+]", action: "Forward" },
      { keys: "Meta+ArrowLeft", action: "Back", inText: true },
      { keys: "Meta+ArrowRight", action: "Forward", inText: true },
      legacyBack,
    ];
  return [
    { keys: "Alt+ArrowLeft", action: "Back" },
    { keys: "Alt+ArrowRight", action: "Forward" },
    legacyBack,
  ];
}

function prevented(shortcut: NavShortcut) {
  if (!shortcut.quiet) showStatusNote(`${shortcut.action} (${keysLabel(shortcut.keys)}) prevented`);
}

function isReload(e: KeyboardEvent, platform: KeybindingPlatform) {
  if (e.key === "F5") return true;
  const mod = platform === "mac" ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  return mod && !e.altKey && e.key.toLowerCase() === "r";
}

/** Listens after every studio and app hotkey, so keys they handle never get here. */
export function useNavKeyGuard() {
  const enabled = useSetting("browser.preventShortcuts");
  useEffect(() => {
    if (!enabled) return;
    // Also the two-finger swipe back and forward, where the browser lets a page turn it off.
    const roots = [document.documentElement, document.body];
    for (const el of roots) el.style.overscrollBehaviorX = "none";
    return () => {
      for (const el of roots) el.style.overscrollBehaviorX = "";
    };
  }, [enabled]);
  useEffect(() => {
    // Blocked when the setting is on; otherwise let through unless it would lose unsaved work.
    const platform = keybindingPlatform();
    const nav = navShortcuts(platform);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (isReload(e, platform)) {
        if (enabled) {
          e.preventDefault();
          showStatusNote("Reload prevented");
        } else if (wouldLoseWork()) {
          e.preventDefault();
          confirmLeave({ verb: "Reload", proceed: reloadPage });
        }
        return;
      }
      if (!enabled) return;
      const typing = isTextField(e.target as Element | null);
      const shortcut = nav.find((s) => matchesKeys(e, s.keys, platform) && !(s.inText && typing));
      if (!shortcut) return;
      e.preventDefault();
      prevented(shortcut);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}

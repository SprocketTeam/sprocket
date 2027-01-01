import {
  formatKeys,
  keybindingPlatform,
  matchesKeys,
  normalKeys,
  type KeybindingPlatform,
} from "@sprocket/lang";
import { registerShortcut } from "@ui-sdk/core/shortcuts";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { isTextField } from "./desktop/textFocus.ts";

/** Keys the way they're shown: ⇧⌘S on a Mac, and Ctrl+Shift+S elsewhere. */
export const keysLabel = (keys: string, platform?: KeybindingPlatform) =>
  formatKeys(keys, platform, "");

export interface Shortcut {
  keys: string;
  run: (event: KeyboardEvent) => void;
  /** Checked at each press. While it's false, the keys are the browser's. */
  when?: (event: KeyboardEvent) => boolean;
  /** It works over an open dialog too. */
  inDialogs?: boolean;
  description?: string;
}

const DIALOG = ':is([data-slot="dialog-content"], [data-slot="alert-dialog-content"])[data-open]';
export const topDialog = (doc: Document) => [...doc.querySelectorAll(DIALOG)].at(-1);

// Escape and keys with Control or Command work while someone types. Option types characters.
const worksInText = (keys: string) => /(^|\+)(Mod|Control|Meta)\+|(^|\+)Escape$/.test(keys);

const LISTS = '[role="tree"], [role="menu"], [role="listbox"], [role="combobox"]';

/** Lists use letters to find an item. */
const findsItem = (e: KeyboardEvent) =>
  e.key.length === 1 &&
  !e.ctrlKey &&
  !e.metaKey &&
  !e.altKey &&
  e.target instanceof Element &&
  !!e.target.closest(LISTS);

/** A press the way ui-sdk reads it. `matchesKeys` decides, because it knows more layouts. */
function pressed(e: KeyboardEvent) {
  const held = [e.ctrlKey && "ctrl", e.metaKey && "meta", e.altKey && "alt", e.shiftKey && "shift"];
  const key = e.key === " " ? "space" : e.key === "+" ? "=" : e.key;
  return [...held.filter(Boolean), key].join("+");
}

const TEXT_KEYS = new Set(["Mod+A", "Mod+C", "Mod+V", "Mod+X", "Mod+Z", "Mod+Shift+Z", "Mod+Y"]);

/** Characters ui-sdk can't name: a plus sign that isn't Shift and =, like the German one, and ß. */
const unnamed = (e: KeyboardEvent) =>
  e.key === "+" || (e.key.length === 1 && e.key.toUpperCase().length > 1);

/** Listens for shortcuts in a window's document. Two with the same keys: the last one wins. */
function listenForShortcuts(shortcuts: Shortcut[], doc: Document) {
  const win = doc.defaultView ?? window;
  let event: KeyboardEvent | undefined;
  const now = () => (event?.eventPhase ? event : undefined);
  const matches = ({ keys, when }: Shortcut, e: KeyboardEvent) =>
    matchesKeys(e, keys) && !findsItem(e) && (!when || when(e));
  const run = ({ run }: Shortcut, e: KeyboardEvent) => {
    e.stopPropagation();
    run(e);
  };
  const note = (e: KeyboardEvent) => void (event = e);
  win.addEventListener("keydown", note, true);
  const stops = shortcuts.map((shortcut) => {
    const keys = normalKeys(shortcut.keys);
    return registerShortcut(
      () => {
        const e = now();
        if (!e) return keys;
        return matches(shortcut, e) ? pressed(e) : undefined;
      },
      (e) => run(shortcut, e),
      {
        allowInInput: worksInText(keys),
        // Held keys go on, so the browser never gets the repeats of a key that's ours.
        repeat: true,
        layer: () => (shortcut.inDialogs && topDialog(doc)) || doc.body,
        description: shortcut.description,
      },
    );
  });
  const rest = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing) return;
    const inDialog = !!topDialog(doc);
    if (!inDialog && !unnamed(e)) return;
    const shortcut = shortcuts.findLast((s) => matches(s, e));
    if (!shortcut) return;
    const keys = normalKeys(shortcut.keys);
    const typing = isTextField(e.target as Element | null);
    if (inDialog && !shortcut.inDialogs) {
      // The browser would save or print the page behind the dialog.
      if (worksInText(keys) && !(typing && TEXT_KEYS.has(keys))) e.preventDefault();
    } else if (unnamed(e) && (!typing || worksInText(keys))) {
      e.preventDefault();
      run(shortcut, e);
    }
  };
  doc.addEventListener("keydown", rest);
  return () => {
    for (const stop of stops) stop();
    win.removeEventListener("keydown", note, true);
    doc.removeEventListener("keydown", rest);
  };
}

let shown: Shortcut[] = [];
const stops = new Map<Document, () => void>();

/** Listens in a window, until it closes. Shortcuts work in every window of the editor. */
export function addShortcutWindow(doc: Document) {
  stops.set(doc, listenForShortcuts(shown, doc));
  return () => {
    stops.get(doc)?.();
    stops.delete(doc);
  };
}

export function useShortcuts(shortcuts: Shortcut[]) {
  const latest = useRef(shortcuts);
  useLayoutEffect(() => void (latest.current = shortcuts));
  const keys = shortcuts.map((s) => `${s.keys} ${s.inDialogs ?? ""}`).join("\n");
  useEffect(() => {
    shown = latest.current.map((shortcut, i) => ({
      ...shortcut,
      run: (e) => latest.current[i]?.run(e),
      when: (e) => latest.current[i]?.when?.(e) ?? true,
    }));
    const remove = addShortcutWindow(document);
    for (const doc of stops.keys())
      if (doc !== document) {
        stops.get(doc)!();
        stops.set(doc, listenForShortcuts(shown, doc));
      }
    return () => {
      remove();
      shown = [];
    };
  }, [keys]);
}

const HELD = new Set(["Control", "Shift", "Alt", "Meta", "AltGraph"]);

/** The keys of a press, or null for a held modifier alone and keys that can't be saved. */
export function recordedKeys(e: KeyboardEvent, platform?: KeybindingPlatform): string | null {
  if (HELD.has(e.key) || e.isComposing || ["Process", "Unidentified"].includes(e.key)) return null;
  const typed = (platform ?? keybindingPlatform()) !== "mac" && e.getModifierState("AltGraph");
  const held = [
    e.ctrlKey && !typed && "Control",
    e.altKey && !typed && "Alt",
    e.shiftKey && "Shift",
    e.metaKey && "Meta",
  ];
  const key = e.key === " " ? "Space" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return key.trim() ? normalKeys([...held.filter(Boolean), key].join("+"), platform) : null;
}

/** Waits for the next keys pressed, and keeps them from everything else. Escape cancels. */
export function useKeyRecorder(options: {
  onRecord: (keys: string) => void;
  /** Why these keys can't be used. */
  problem: (keys: string) => string | undefined;
  onProblem: (problem: string) => void;
  onCancel: () => void;
}) {
  const [recording, setRecording] = useState(false);
  const { onRecord, problem, onProblem, onCancel } = options;
  // What's held from the recorded press, whose repeats aren't new presses.
  const releasing = useRef<string | null>(null);
  const press = useEffectEvent((e: KeyboardEvent) => {
    if (!recording && e.code !== releasing.current) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!recording || e.repeat) return;
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
    if (e.key === "Escape" || (plain && (e.key === "Backspace" || e.key === "Delete"))) {
      setRecording(false);
      return onCancel();
    }
    const keys = recordedKeys(e);
    if (!keys) return;
    const wrong = problem(keys);
    if (wrong) return onProblem(wrong);
    releasing.current = e.code;
    setRecording(false);
    onRecord(keys);
  });
  useEffect(() => {
    const down = (e: KeyboardEvent) => press(e);
    const up = () => void (releasing.current = null);
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", up);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", up);
    };
  }, []);
  return {
    recording,
    record: () => setRecording(true),
    cancel: () => {
      setRecording(false);
      onCancel();
    },
  };
}

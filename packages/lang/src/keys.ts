import { ariaKeyshortcuts, matchesShortcut } from "@ui-sdk/core/shortcuts";
import type { KeybindingPlatform } from "./extensions.ts";
import { keybindingPlatform } from "./extensions/manifest.ts";

const KEYS = [
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".split(""),
  ..."Space Enter Escape Tab Backspace Delete ArrowUp ArrowDown ArrowLeft ArrowRight".split(" "),
  ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`),
];
/** Held keys that also work alone, like Alt to show more. */
const HELD = ["Shift", "Alt", "Control", "Meta"];
const MODIFIERS = ["", "Mod+", "Shift+", "Alt+", "Mod+Shift+"];

// Names people type for keys whose labels are symbols (⌘, ↵) or differ by platform.
const KEY_WORDS: Record<string, string[]> = {
  Mod: ["mod", "cmd", "command", "ctrl", "control", "⌘"],
  Control: ["control", "ctrl", "⌃"],
  Meta: ["meta", "cmd", "command", "windows", "⌘"],
  Shift: ["shift", "⇧"],
  Alt: ["alt", "option", "opt", "⌥"],
  Enter: ["enter", "return", "↵"],
  Escape: ["escape", "esc"],
  Backspace: ["backspace", "delete", "⌫"],
  Delete: ["delete", "del", "forward delete", "⌦"],
  Space: ["space", "spacebar"],
  Tab: ["tab", "⇥"],
  ArrowUp: ["arrowup", "up", "up arrow", "↑"],
  ArrowDown: ["arrowdown", "down", "down arrow", "↓"],
  ArrowLeft: ["arrowleft", "left", "left arrow", "←"],
  ArrowRight: ["arrowright", "right", "right arrow", "→"],
};

export interface KeyOption {
  label: string;
  value: string;
  keywords: string[];
}

const MODIFIER_KEYS = ["Control", "Alt", "Shift", "Meta"];

const OTHER_NAMES: Record<string, string> = { os: "Meta", win: "Meta", commandorcontrol: "Mod" };

/** Keys apart, with a plus sign as a key: "Control++" is Control and +. */
function splitKeys(keys: string): string[] {
  const parts = keys.endsWith("+")
    ? [...keys.slice(0, -1).split("+").filter(Boolean), "+"]
    : keys.split("+");
  return parts.map((part) => OTHER_NAMES[part.toLowerCase()] ?? part);
}

const resolvedKeys = new Map<string, string[]>();

/** Their modifiers in the order menus write them, and the key: `["Shift", "Meta", "S"]`. */
function resolved(keys: string, platform: KeybindingPlatform): string[] {
  const id = `${platform} ${keys}`;
  let found = resolvedKeys.get(id);
  // Every key press asks about every shortcut.
  if (!found) resolvedKeys.set(id, (found = resolve(keys, platform)));
  return [...found];
}

function resolve(keys: string, platform: KeybindingPlatform): string[] {
  const parts = splitKeys(keys);
  const key = parts.pop()!;
  const held = parts.length ? ariaKeyshortcuts(parts.join("+"), platform === "mac").split("+") : [];
  const named = key === "+" || key === " " ? key : ariaKeyshortcuts(key, platform === "mac");
  return [...MODIFIER_KEYS.filter((m) => held.includes(m)), named === " " ? "Space" : named];
}

const MAC_HELD: Record<string, string> = { Control: "⌃", Alt: "⌥", Shift: "⇧", Meta: "⌘" };
const SYMBOLS: Record<string, string> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Enter: "↵",
  Escape: "Esc",
  Backspace: "⌫",
  Delete: "⌦",
  Tab: "⇥",
};

/** Keys the way the platform writes them: ⌘ ⇧ S on a Mac, and Ctrl+Shift+S elsewhere. */
export function formatKeys(keys: string, platform = keybindingPlatform(), gap = " "): string {
  const mac = platform === "mac";
  const held: Record<string, string> = mac
    ? MAC_HELD
    : { Control: "Ctrl", Meta: platform === "win" ? "Win" : "Super" };
  return resolved(keys, platform)
    .map((key) => held[key] ?? SYMBOLS[key] ?? key)
    .join(mac ? gap : "+");
}

/** The one way to write the same keys, with Mod for the platform's main modifier. */
export function normalKeys(keys: string, platform = keybindingPlatform()): string {
  const parts = resolved(keys, platform);
  const key = parts.pop()!;
  const [main, other] = platform === "mac" ? ["Meta", "Control"] : ["Control", "Meta"];
  if (!parts.includes(main!) || parts.includes(other!)) return [...parts, key].join("+");
  return ["Mod", ...parts.filter((part) => part !== main), key].join("+");
}

// What a key press says about itself. This package has no DOM types.
export interface PressedKeys {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  isComposing?: boolean;
  getModifierState?(modifier: string): boolean;
}

const PUNCTUATION: Record<string, string> = {
  Backquote: "`",
  Backslash: "\\",
  BracketLeft: "[",
  BracketRight: "]",
  Comma: ",",
  Equal: "=",
  Minus: "-",
  Period: ".",
  Quote: "'",
  Semicolon: ";",
  Slash: "/",
};

/** Whether a key press is these keys, on any keyboard layout. */
export function matchesKeys(
  event: PressedKeys,
  keys: string,
  platform = keybindingPlatform(),
): boolean {
  if (typeof event.key !== "string") return false;
  let { ctrlKey, altKey } = event;
  const { key, code, metaKey, shiftKey } = event;
  // AltGr types characters, and Windows says it's Control and Alt. It never means a shortcut
  // with those, so Polish ą isn't Ctrl+Alt+A.
  const typedWithAltGraph =
    platform !== "mac" &&
    !!event.getModifierState?.("AltGraph") &&
    (key === "Dead" || (key.length === 1 && !/^[A-Za-z0-9]$/.test(key)));
  if (typedWithAltGraph) ctrlKey = altKey = false;
  const parts = resolved(keys, platform);
  const name = parts.pop()!;
  const held = (modifier: string) => parts.includes(modifier);
  if (ctrlKey !== held("Control") || altKey !== held("Alt") || metaKey !== held("Meta"))
    return false;
  const sameShift = shiftKey === held("Shift");
  if (/^\[\w{2,}\]$/.test(name)) return name === `[${code}]` && sameShift;
  // Shift may be how the layout types the character itself, like 0 in French.
  const symbol = key.length === 1 && key.toLowerCase() === key.toUpperCase();
  if (key === name && symbol) return sameShift || !held("Shift");
  if (typedWithAltGraph) return key.toLowerCase() === name.toLowerCase() && sameShift;
  // A letter typed on its own is that letter, wherever it is, except on the number row.
  const latin = /^\p{Script_Extensions=Latin}$/u.test(key) && !/^[A-Za-z]$/.test(key);
  if (latin && !code.startsWith("Digit") && !altKey && !ctrlKey && !metaKey)
    return key.toUpperCase() === name && sameShift;
  const pressed = { key, code, ctrlKey, altKey, metaKey, shiftKey } as Parameters<
    typeof matchesShortcut
  >[0];
  if (matchesShortcut(pressed, [...parts, name].join("+"), platform === "mac")) return true;
  // Layouts with something else on the punctuation keys (Russian б on the comma key) use their places.
  if (!sameShift || PUNCTUATION[code] !== name) return false;
  return key === "Dead" || (/^[!-~]$/.test(key) ? shiftKey && symbol : key.length === 1);
}

let options: KeyOption[] | undefined;

export function keyOptions(): KeyOption[] {
  // Labels depend on the platform, so they're made on first use rather than at import.
  const platform = keybindingPlatform();
  return (options ??= [
    ...MODIFIERS.flatMap((mods) =>
      KEYS.map((key) => ({
        // The sign alone isn't on every keyboard.
        label: formatKeys(mods + key, platform).replace("↵", "↵Enter"),
        value: mods + key,
        keywords: keyWords(mods + key),
      })),
    ),
    ...HELD.map((key) => ({
      label: key === "Meta" && platform !== "mac" ? "Windows" : formatKeys(key, platform),
      value: key,
      keywords: keyWords(key),
    })),
  ]);
}

export function keyWords(key: string): string[] {
  return key.split("+").flatMap((part) => KEY_WORDS[part] ?? [part.toLowerCase()]);
}

/** How well `query` names `key` ("cmd s", "ctrl+return"): lower is better, null is no match. */
export function matchKey(key: string, query: string): number | null {
  const tokens = query
    .toLowerCase()
    .split(/[\s+]+/)
    .filter(Boolean);
  if (!tokens.length) return 0;
  const parts = key.split("+").map((part) => KEY_WORDS[part] ?? [part.toLowerCase()]);
  // Tries every pairing, so "s shift" gives Shift to "shift" and Space to "s".
  const pair = (at: number, left: string[][]): number | null => {
    const token = tokens[at];
    if (token === undefined) return left.length * 2;
    let best: number | null = null;
    for (const words of left) {
      if (!words.some((w) => w.startsWith(token))) continue;
      const rest = pair(
        at + 1,
        left.filter((other) => other !== words),
      );
      if (rest === null) continue;
      const score = rest + (words.includes(token) ? 0 : 1);
      if (best === null || score < best) best = score;
    }
    return best;
  };
  return pair(0, parts);
}

export const keyLabel = (key: string) => keyOptions().find((o) => o.value === key)?.label ?? key;

const MODIFIER_NAMES = /^(?:mod|control|ctrl|alt|option|shift|meta|command|cmd|opt)$/i;

export function keyProblem(key: string): string | undefined {
  if (HELD.includes(key)) return undefined;
  if (!key.trim()) return "Hotkey cannot be empty";
  const parts = splitKeys(key).map((part) => part.trim());
  if (parts.some((part) => !part)) return "Invalid hotkey format: empty parts detected";
  const unknown = parts.slice(0, -1).find((part) => !MODIFIER_NAMES.test(part));
  if (unknown) return `Unknown modifier: '${unknown}'`;
  if (MODIFIER_NAMES.test(parts.at(-1)!))
    return `\`${key}\` needs a key to press with its modifiers.`;
  return undefined;
}

interface KeyPress {
  key: string;
  code: string;
  repeat: boolean;
}

/** Whether the keyboard event is `key`, a key's name without modifiers. */
function isKey(e: KeyPress, key: string): boolean {
  if (key === "Space") return e.code === "Space" || e.key === " ";
  if (/^[A-Z]$/.test(key)) return e.code === `Key${key}` || e.key.toUpperCase() === key;
  if (/^\d$/.test(key)) return e.code === `Digit${key}` || e.code === `Numpad${key}`;
  return e.key === key;
}

function listenFor(type: "keydown" | "keyup", key: string, fire: () => void, target: unknown) {
  const heard = (event: Event) => {
    const e = event as unknown as KeyPress;
    if (!e.repeat && isKey(e, key)) fire();
  };
  const on = target as EventTarget;
  on.addEventListener(type, heard);
  return () => on.removeEventListener(type, heard);
}

/** With modifiers in it, like Mod+S, it's when the main key is let go. */
export const listenForKeyUp = (key: string, fire: () => void, target: unknown) =>
  listenFor("keyup", key.split("+").at(-1)!, fire, target);

const ACTIVATE = "Enter Space";
const UP_DOWN = "ArrowUp ArrowDown";
const LEFT_RIGHT = "ArrowLeft ArrowRight";
const ARROWS = `${UP_DOWN} ${LEFT_RIGHT}`;
const PAGES = "Home End PageUp PageDown";

// The keys a focused control uses itself (the ARIA Authoring Practices). ABC is typing to find an item.
const CONTROL_KEYS: Record<string, string> = {
  button: ACTIVATE,
  summary: ACTIVATE,
  tab: ACTIVATE,
  option: ACTIVATE,
  treeitem: ACTIVATE,
  menuitem: ACTIVATE,
  menuitemcheckbox: ACTIVATE,
  menuitemradio: ACTIVATE,
  link: "Enter",
  a: "Enter",
  checkbox: "Space",
  switch: "Space",
  radio: `${ARROWS} Space`,
  radiogroup: `${ARROWS} Space`,
  menu: `${ARROWS} Home End ${ACTIVATE} ABC`,
  menubar: `${ARROWS} Home End ${ACTIVATE} ABC`,
  tree: `${ARROWS} Home End ${ACTIVATE} ABC`,
  listbox: `${UP_DOWN} Home End ${ACTIVATE} ABC`,
  combobox: `${UP_DOWN} Home End ${ACTIVATE} ABC`,
  tablist: `${LEFT_RIGHT} Home End ${ACTIVATE}`,
  toolbar: `${LEFT_RIGHT} Home End`,
  grid: `${ARROWS} ${PAGES} ${ACTIVATE}`,
  treegrid: `${ARROWS} ${PAGES} ${ACTIVATE}`,
  slider: `${ARROWS} ${PAGES}`,
  range: `${ARROWS} ${PAGES}`,
  spinbutton: `${UP_DOWN} ${PAGES}`,
};
const BUTTON_INPUTS = ["button", "submit", "reset", "image", "color", "file"];

interface Control {
  localName?: string;
  type?: string;
  readOnly?: boolean;
  isContentEditable?: boolean;
  getAttribute?(name: string): string | null;
}

/** Whether something focused inside `target` uses this key: a field someone types in, or a button's Enter. */
function isTakenByControl(event: Event & PressedKeys, keys: string, target: unknown): boolean {
  if (event.ctrlKey || event.metaKey || splitKeys(keys).at(-1) === "Escape") return false;
  const key = event.key === " " ? "Space" : event.key;
  for (const node of event.composedPath()) {
    if (node === target) return false;
    const el = node as Control;
    const role = el.getAttribute?.("role")?.trim().split(/\s+/)[0];
    const input = el.localName === "input" ? (el.type ?? "text") : undefined;
    let control = role || el.localName || "";
    if (input) control = BUTTON_INPUTS.includes(input) ? "button" : input;
    if (input ? !(control in CONTROL_KEYS) : el.localName === "textarea") {
      if (!el.readOnly) return true;
    } else if (el.localName === "select" || el.isContentEditable) return true;
    if (role === "textbox" || role === "searchbox") return true;
    if (event.altKey) continue;
    const taken = (Object.hasOwn(CONTROL_KEYS, control) ? CONTROL_KEYS[control]! : "").split(" ");
    if (taken.includes(key) && !(event.shiftKey && ACTIVATE.includes(key))) return true;
    if (taken.includes("ABC") && key.length === 1) return true;
  }
  return false;
}

export function listenForKey(key: string, fire: () => void, target: unknown): () => void {
  if (HELD.includes(key)) return listenFor("keydown", key, fire, target);
  const heard = (event: Event) => {
    const e = event as Event & PressedKeys;
    if (e.isComposing || !matchesKeys(e, key) || isTakenByControl(e, key, target)) return;
    event.preventDefault();
    event.stopPropagation();
    fire();
  };
  const on = target as EventTarget;
  on.addEventListener("keydown", heard);
  return () => on.removeEventListener("keydown", heard);
}

export const sameKey = (a: string, b: string) => a === b || normalKeys(a) === normalKeys(b);

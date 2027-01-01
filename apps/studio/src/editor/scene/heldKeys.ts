// Keys held down in the running app, for `keyDown(key)`. Only the app's surfaces count, so keys
// typed into the editor never reach the learner's game.
// Keys are physical (KeyboardEvent.code), so Shift+1 still holds 1.
const held = new Set<string>();
/** When each key last went down, in seconds since 1970, from the event's time and not when it was heard. */
const pressedAt = new Map<string, number>();
const mods = { shift: false, alt: false, ctrl: false, meta: false };

const ALIASES: Record<string, string> = {
  " ": "space",
  spacebar: "space",
  up: "arrowup",
  down: "arrowdown",
  left: "arrowleft",
  right: "arrowright",
  return: "enter",
  esc: "escape",
};

const canonical = (name: string) => {
  const lower = name.toLowerCase();
  return ALIASES[lower] ?? lower;
};

function nameOf(e: KeyboardEvent): string | undefined {
  const code = e.code;
  if (code) {
    if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
    if (/^(Digit|Numpad)\d$/.test(code)) return code.at(-1);
    if (code === "NumpadEnter") return "enter";
    return code.toLowerCase();
  }
  return e.key ? canonical(e.key) : undefined;
}

const MODIFIER: Record<string, () => boolean> = {
  shift: () => mods.shift,
  alt: () => mods.alt,
  option: () => mods.alt,
  ctrl: () => mods.ctrl,
  control: () => mods.ctrl,
  meta: () => mods.meta,
  cmd: () => mods.meta,
  // Mod is Command on a Mac and Control elsewhere; either counts.
  mod: () => mods.meta || mods.ctrl,
};

/** Whether `key` is held now: "W", "space", "ArrowUp", or a combo like "Mod+S". Extra modifiers don't matter. */
export function isKeyDown(key: string): boolean {
  const parts = key.split("+").map(canonical);
  const main = parts.pop();
  if (!main) return false;
  if (!parts.every((part) => MODIFIER[part]?.() ?? false)) return false;
  return MODIFIER[main]?.() ?? held.has(main);
}

const SIDES = ["left", "right"];

/** When `key` last went down; the main key's time for a combo like "Mod+S". */
export function keyPressTime(key: string): number {
  const main = canonical(key.split("+").at(-1)!);
  const name = { ctrl: "control", option: "alt", cmd: "meta" }[main] ?? main;
  const names = name === "mod" ? ["meta", "control"] : [name];
  const codes = names.flatMap((n) => [n, ...SIDES.map((side) => n + side)]);
  return Math.max(0, ...codes.map((code) => pressedAt.get(code) ?? 0));
}

export const clearPressTimes = () => pressedAt.clear();

export function clearHeldKeys() {
  held.clear();
  mods.shift = mods.alt = mods.ctrl = mods.meta = false;
}

function readMods(e: KeyboardEvent | PointerEvent) {
  mods.shift = !!e.shiftKey;
  mods.alt = !!e.altKey;
  mods.ctrl = !!e.ctrlKey;
  mods.meta = !!e.metaKey;
}

/** Watches these surfaces; call the result to stop. */
export function trackHeldKeys(targets: EventTarget[]): () => void {
  const down = (event: Event) => {
    const e = event as KeyboardEvent;
    readMods(e);
    const name = nameOf(e);
    if (name) held.add(name);
    if (name && !e.repeat) {
      // An event's time counts from when its own window opened.
      const late = (e.view?.performance ?? performance).now() - e.timeStamp;
      pressedAt.set(name, (Date.now() - late) / 1000);
    }
  };
  const up = (event: Event) => {
    const e = event as KeyboardEvent;
    readMods(e);
    const name = nameOf(e);
    if (name) held.delete(name);
    // A Mac sends no keyup for keys let go while Command was down.
    if (e.key === "Meta") for (const k of held) if (!k.startsWith("meta")) held.delete(k);
  };
  // The mouse says which modifiers are held even when the app doesn't have the keyboard focus.
  const moved = (event: Event) => readMods(event as PointerEvent);
  for (const target of targets) {
    target.addEventListener("pointermove", moved);
    target.addEventListener("keydown", down);
    target.addEventListener("keyup", up);
  }
  // A key let go after focus left the app never sends its keyup here.
  globalThis.addEventListener?.("keyup", up);
  globalThis.addEventListener?.("blur", clearHeldKeys);
  return () => {
    for (const target of targets) {
      target.removeEventListener("pointermove", moved);
      target.removeEventListener("keydown", down);
      target.removeEventListener("keyup", up);
    }
    globalThis.removeEventListener?.("keyup", up);
    globalThis.removeEventListener?.("blur", clearHeldKeys);
  };
}

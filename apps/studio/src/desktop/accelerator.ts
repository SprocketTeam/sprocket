const MODIFIERS: Record<string, string> = {
  Mod: "CmdOrCtrl",
  Meta: "Super",
  Control: "Ctrl",
  Ctrl: "Ctrl",
  Alt: "Alt",
  Shift: "Shift",
};

/**
 * Turns keys ("Mod+Shift+E") into a Tauri accelerator ("CmdOrCtrl+Shift+E").
 * Keys without a Cmd, Ctrl or Alt modifier (other than function keys) get none: a native
 * menu would take them from text fields and from Blockly.
 */
export function toAccelerator(hotkey: string | undefined): string | undefined {
  if (!hotkey) return undefined;
  const parts = hotkey === "+" ? ["+"] : hotkey.split("+");
  const key = parts.pop();
  if (!key) return undefined;
  const modifiers = parts.map((part) => MODIFIERS[part]);
  if (modifiers.some((m) => m === undefined)) return undefined;
  const functionKey = /^F([1-9]|1\d|2[0-4])$/.test(key);
  if (!functionKey && !modifiers.some((m) => m !== "Shift")) return undefined;
  return [...modifiers, key.length === 1 ? key.toUpperCase() : key].join("+");
}

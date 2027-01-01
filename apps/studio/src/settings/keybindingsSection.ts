import { COMMANDS, hotkeysOf, shortcut, type Command } from "../editor/shell/commands.ts";
import { setKeybindings } from "./keybindings.ts";
import type { Keybindings } from "./schema.ts";

export const listed = () => COMMANDS.filter((c) => !c.keys);

export function bound(command: Command, bindings: Keybindings): string[] {
  return hotkeysOf(command, bindings);
}

export function matchingCommands(query: string, bindings: Keybindings) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return listed().filter((c) => {
    const text = [
      c.id,
      c.title,
      c.group,
      c.keywords ?? "",
      ...bound(c, bindings).flatMap((k) => [k, shortcut(k)]),
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export function resetAllKeybindings() {
  setKeybindings({});
}

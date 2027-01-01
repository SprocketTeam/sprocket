import { keybindingPlatform, type KeybindingPlatform } from "@sprocket/lang";
import { getSetting, useSetting, type SettingValues } from "../settings.ts";
import { keysLabel } from "../shortcuts.ts";

const enterRenames = (setting: SettingValues["editor.enterKey"], platform: KeybindingPlatform) =>
  setting === "auto" ? platform === "mac" : setting === "rename";

type Press = Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">;

/** What Enter, F2, and Mod+Down do to a node or a file in a list. */
export function rowKey(
  e: Press,
  setting = getSetting("editor.enterKey"),
  platform = keybindingPlatform(),
): "rename" | "open" | null {
  if (e.altKey || e.shiftKey) return null;
  if (e.key === "ArrowDown" && (platform === "mac" ? e.metaKey : e.ctrlKey)) return "open";
  if (e.metaKey || e.ctrlKey) return null;
  if (e.key === "F2") return "rename";
  if (e.key !== "Enter") return null;
  return enterRenames(setting, platform) ? "rename" : "open";
}

/** The same keys, for menus. */
export function useRowKeys() {
  const renames = enterRenames(useSetting("editor.enterKey"), keybindingPlatform());
  return renames
    ? { rename: keysLabel("Enter"), open: keysLabel("Mod+ArrowDown") }
    : { rename: "F2", open: keysLabel("Enter") };
}

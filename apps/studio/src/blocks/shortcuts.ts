import * as Blockly from "blockly/core";
import { canRedo, canUndo, undoFromMenu } from "./undoBridge.ts";
import { activeWorkspace, refocus } from "./workspace.ts";

export type EditAction = "undo" | "redo" | "cut" | "copy" | "paste" | "duplicate" | "delete";

const NAMES: Record<Exclude<EditAction, "undo" | "redo">, string> = {
  cut: Blockly.ShortcutItems.names.CUT,
  copy: Blockly.ShortcutItems.names.COPY,
  paste: Blockly.ShortcutItems.names.PASTE,
  duplicate: Blockly.ShortcutItems.names.DUPLICATE,
  delete: Blockly.ShortcutItems.names.DELETE,
};

export function canEdit(action: EditAction) {
  if (action === "undo") return canUndo();
  if (action === "redo") return canRedo();
  return !!activeWorkspace();
}

// Runs whatever the action's key would, so the menu and the keyboard can't disagree
// (multi-select, cross-tab paste and Blockly's own handlers all chain on the same key).
export function runEdit(action: EditAction) {
  if (action === "undo" || action === "redo") {
    undoFromMenu(action);
    return true;
  }
  const workspace = activeWorkspace();
  if (!workspace) return false;
  const focus = Blockly.getFocusManager();
  refocus(workspace);
  const { registry } = Blockly.ShortcutRegistry;
  const all = registry.getRegistry();
  const key = all[NAMES[action]]?.keyCodes?.[0];
  if (key === undefined) return false;
  const scope = { focusedNode: focus.getFocusedNode() ?? workspace };
  const event = new KeyboardEvent("keydown", { cancelable: true });
  for (const name of registry.getShortcutNamesByKeyCode(String(key)) ?? []) {
    const shortcut = all[name];
    if (!shortcut?.callback) continue;
    if (shortcut.preconditionFn && !shortcut.preconditionFn(workspace, scope)) continue;
    if (shortcut.callback(workspace, event, shortcut, scope)) return true;
  }
  return false;
}

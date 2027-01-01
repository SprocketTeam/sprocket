import { usesNativeMenubar } from "./platform.ts";

const TEXT_INPUTS = /^(text|search|email|url|tel|password|number)$/;

export function isTextField(element: Element | null) {
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLInputElement) return TEXT_INPUTS.test(element.type);
  return element instanceof HTMLElement && element.isContentEditable;
}

// Selected page text (a message, a README) copies like a text field; the block canvas keeps its own commands.
export function hasTextSelection() {
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed || !selection.toString().trim()) return false;
  const node = selection.anchorNode;
  const element = node instanceof Element ? node : node?.parentElement;
  return !element?.closest(".injectionDiv");
}

export const textFocused = () => isTextField(document.activeElement) || hasTextSelection();

export type TextCommand = "cut" | "copy" | "paste" | "undo" | "redo" | "selectAll";

export const canRunTextCommand = () => usesNativeMenubar() && textFocused();

/** On macOS, sends the focused text the system's own command, as Edit ▸ Paste would. */
export function runTextCommand(action: TextCommand | "duplicate" | "delete") {
  if (action === "duplicate" || action === "delete" || !canRunTextCommand()) return false;
  void import("@tauri-apps/api/core").then(({ invoke }) =>
    invoke("text_command", { action }).catch(() => {}),
  );
  return true;
}

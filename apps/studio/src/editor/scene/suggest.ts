// VS Code's keys. macOS keeps ⌃Space for switching input sources when there are several; ⌥Esc always reaches the page.
export const SUGGEST_HOTKEYS = ["Control+Space", "Alt+Escape"];

// Keyed by each code view's root, so this module stays free of CodeMirror.
const suggesters = new WeakMap<Element, () => void>();

export function registerSuggest(editor: Element, open: () => void) {
  suggesters.set(editor, open);
  return () => void suggesters.delete(editor);
}

const focusedEditor = () => document.activeElement?.closest(".cm-editor") ?? null;

export const inCodeEditor = () => focusedEditor() !== null;

/** Opens completions in the focused code view, when it takes typing. */
export function suggestHere() {
  const editor = focusedEditor();
  return editor ? suggesters.get(editor) : undefined;
}

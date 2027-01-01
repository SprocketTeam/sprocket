import { matchesKeys } from "@sprocket/lang";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { inCodeEditor, registerSuggest, SUGGEST_HOTKEYS, suggestHere } from "./suggest.ts";

const key = (init: Partial<KeyboardEvent>) =>
  ({ ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...init }) as KeyboardEvent;

const suggests = (event: KeyboardEvent, platform: "mac" | "win") =>
  SUGGEST_HOTKEYS.some((hotkey) => matchesKeys(event, hotkey, platform));

describe("Trigger Suggest keys", () => {
  test("⌃Space and ⌥Esc on macOS, like VS Code", () => {
    expect(suggests(key({ key: " ", code: "Space", ctrlKey: true }), "mac")).toBe(true);
    expect(suggests(key({ key: "Escape", code: "Escape", altKey: true }), "mac")).toBe(true);
    expect(suggests(key({ key: " ", code: "Space", metaKey: true }), "mac")).toBe(false);
  });

  test("Ctrl+Space elsewhere", () => {
    expect(suggests(key({ key: " ", code: "Space", ctrlKey: true }), "win")).toBe(true);
  });
});

describe("suggestHere", () => {
  afterEach(() => vi.unstubAllGlobals());

  const focus = (editor: object | null) =>
    vi.stubGlobal("document", { activeElement: { closest: () => editor } });

  test("opens the focused code view's completions", () => {
    const editor = {} as Element;
    const open = vi.fn();
    const off = registerSuggest(editor, open);
    focus(editor);
    expect(inCodeEditor()).toBe(true);
    suggestHere()?.();
    expect(open).toHaveBeenCalledOnce();
    off();
    expect(suggestHere()).toBeUndefined();
  });

  test("nothing outside a code view", () => {
    focus(null);
    expect(inCodeEditor()).toBe(false);
    expect(suggestHere()).toBeUndefined();
  });
});

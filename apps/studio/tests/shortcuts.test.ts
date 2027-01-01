import { matchesKeys, normalKeys } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { toAccelerator } from "../src/desktop/accelerator.ts";
import { COMMANDS, defaultHotkeys, hotkeysOf, shortcut } from "../src/editor/shell/commands.ts";
import { checkKeybindings } from "../src/settings/schema.ts";
import { SAVED } from "./savedKeybindings.ts";
import { keysLabel, recordedKeys } from "../src/shortcuts.ts";

const press = (key: string, code: string, held = "") =>
  ({
    key,
    code,
    ctrlKey: held.includes("c"),
    altKey: held.includes("a"),
    metaKey: held.includes("m"),
    shiftKey: held.includes("s"),
    getModifierState: (name: string) => name === "AltGraph" && held.includes("g"),
  }) as KeyboardEvent;

describe("saved keybindings", () => {
  test.each([
    ["Mod+Shift+R", press("R", "KeyR", "ms")],
    ["Control+Shift+-", press("_", "Minus", "cs")],
    ["Mod+Shift++", press("+", "Equal", "ms")],
    ["Mod++", press("+", "BracketRight", "m")],
    ["Alt+ç", press("ç", "KeyC", "a")],
    ["Mod+Alt+Shift+ArrowUp", press("ArrowUp", "ArrowUp", "mas")],
    ["Shift+!", press("!", "Digit1", "s")],
    ["Control+Space", press(" ", "Space", "c")],
    ["F6", press("F6", "F6")],
  ])("%s still runs", (keys, event) => {
    expect(matchesKeys(event, keys, "mac")).toBe(true);
    expect(matchesKeys(Object.assign({}, event, { metaKey: !event.metaKey }), keys, "mac")).toBe(
      false,
    );
  });

  test("pass the check for settings files", () => {
    expect(checkKeybindings(SAVED)).toEqual(SAVED);
  });
});

describe("the default keys", () => {
  test("no two ways to write them, and every one can be shown", () => {
    for (const command of COMMANDS)
      for (const keys of defaultHotkeys(command)) {
        expect(normalKeys(normalKeys(keys))).toBe(normalKeys(keys));
        expect(shortcut(keys)).not.toBe("");
      }
  });

  test("a changed binding replaces them", () => {
    const save = COMMANDS.find((c) => c.id === "file.save")!;
    expect(hotkeysOf(save, {})).toEqual(["Mod+S"]);
    expect(hotkeysOf(save, { "file.save": [] })).toEqual([]);
  });

  test("the desktop app's menus keep their accelerators", () => {
    expect(toAccelerator("Mod+Shift+E")).toBe("CmdOrCtrl+Shift+E");
    expect(toAccelerator("Mod+Alt+ArrowRight")).toBe("CmdOrCtrl+Alt+ArrowRight");
    expect(toAccelerator("/")).toBeUndefined();
  });
});

describe("recording keys", () => {
  test("writes them as they were written before", () => {
    expect(recordedKeys(press("s", "KeyS", "m"), "mac")).toBe("Mod+S");
    expect(recordedKeys(press("s", "KeyS", "c"), "mac")).toBe("Control+S");
    expect(recordedKeys(press("K", "KeyK", "cas"), "win")).toBe("Mod+Alt+Shift+K");
    expect(recordedKeys(press("+", "Equal", "ms"), "mac")).toBe("Mod+Shift++");
    expect(recordedKeys(press("ç", "KeyC", "a"), "mac")).toBe("Alt+Ç");
    expect(recordedKeys(press(" ", "Space", "c"), "mac")).toBe("Control+Space");
    expect(recordedKeys(press("Shift", "ShiftLeft", "s"), "mac")).toBeNull();
    expect(recordedKeys(press("@", "KeyQ", "cag"), "win")).toBe("@");
  });

  test("what's recorded is what runs", () => {
    for (const [event, platform] of [
      [press("K", "KeyK", "cas"), "win"],
      [press("+", "BracketRight", "c"), "win"],
      [press("Ω", "KeyZ", "a"), "mac"],
      [press("б", "Comma", "m"), "mac"],
      [press("F5", "F5", "s"), "linux"],
    ] as const)
      expect(matchesKeys(event, recordedKeys(event, platform)!, platform)).toBe(true);
  });

  test("shows them without spaces", () => {
    expect(keysLabel("Mod+Shift+S", "mac")).toBe("⇧⌘S");
    expect(keysLabel("Mod+Shift+S", "win")).toBe("Ctrl+Shift+S");
    expect(keysLabel("Control+Space", "mac")).toBe("⌃Space");
  });
});

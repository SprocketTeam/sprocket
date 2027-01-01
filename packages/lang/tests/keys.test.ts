import { describe, expect, it } from "vite-plus/test";
import { b } from "../src/build.ts";
import { check } from "../src/check.ts";
import {
  formatKeys,
  keyProblem,
  listenForKey,
  listenForKeyUp,
  matchesKeys,
  matchKey,
  normalKeys,
  sameKey,
} from "../src/keys.ts";
import { parseTypeScript } from "../src/typescript/parse.ts";
import { printTypeScript } from "../src/typescript/print.ts";
import { printPython } from "../src/python/print.ts";

describe("matchKey", () => {
  it("finds keys by the names people type", () => {
    expect(matchKey("Mod+S", "cmd s")).toBe(0);
    expect(matchKey("Mod+S", "control+s")).toBe(0);
    expect(matchKey("Mod+Enter", "ctrl return")).toBe(0);
    expect(matchKey("Alt+A", "option a")).toBe(0);
    expect(matchKey("Escape", "esc")).toBe(0);
  });

  it("ranks the closest key first", () => {
    expect(matchKey("Mod+S", "cmd s")!).toBeLessThan(matchKey("Mod+Shift+S", "cmd s")!);
    expect(matchKey("Mod+Enter", "cmd ret")!).toBeLessThan(matchKey("Mod+Shift+Enter", "cmd ret")!);
  });

  it("matches the words in any order", () => {
    expect(matchKey("Shift+Space", "s shift")).toBe(1);
    expect(matchKey("Shift+Space", "shift s")).toBe(1);
  });

  it("rejects keys the query doesn't name", () => {
    expect(matchKey("Shift+S", "cmd s")).toBeNull();
    expect(matchKey("Mod+S", "s s")).toBeNull();
  });
});

/** A keyboard whose events reach what listens. */
function keyboard() {
  const target = new EventTarget();
  const send = (type: string, key: string, repeat = false) =>
    target.dispatchEvent(Object.assign(new Event(type), { key, code: key, repeat }));
  return {
    target,
    down: (key: string, repeat?: boolean) => send("keydown", key, repeat),
    up: (key: string) => send("keyup", key),
  };
}

describe("held keys and letting go", () => {
  it("hears a modifier alone, once for each press", () => {
    const { target, down, up } = keyboard();
    const heard: string[] = [];
    const stops = [
      listenForKey("Alt", () => heard.push("down"), target),
      listenForKeyUp("Alt", () => heard.push("up"), target),
      listenForKeyUp("Space", () => heard.push("space"), target),
    ];
    down("Alt");
    down("Alt", true);
    down("Shift");
    up("Alt");
    up(" ");
    for (const stop of stops) stop();
    up("Alt");
    expect(heard).toEqual(["down", "up", "space"]);
    expect(keyProblem("Alt")).toBeUndefined();
  });

  it("onKeyUp reads back from TypeScript, and Python has it too", () => {
    const program = b.program({
      scripts: [
        b.onKey("Alt", [b.do(b.call("print", b.text("held")))]),
        b.onKeyUp("Alt", [b.do(b.call("print", b.text("let go")))]),
      ],
    });
    expect(check(program).diagnostics).toEqual([]);
    const code = printTypeScript(program).code;
    expect(code).toContain('onKeyUp("Alt"');
    const read = parseTypeScript(code);
    if (read.problem) throw new Error(read.problem.message);
    expect(read.program.scripts.map((s) => s.event)).toEqual(program.scripts.map((s) => s.event));
    expect(printPython(program).code).toContain('@onKeyUp("Alt")');
  });
});

describe("matching a key press", () => {
  const press = (key: string, code: string, held = "") => ({
    key,
    code,
    ctrlKey: held.includes("c"),
    altKey: held.includes("a"),
    metaKey: held.includes("m"),
    shiftKey: held.includes("s"),
    getModifierState: (name: string) => name === "AltGraph" && held.includes("g"),
  });

  it.each([
    ["Mod+S on a Mac", "Mod+S", press("s", "KeyS", "m"), "mac", true],
    ["Mod+S elsewhere", "Mod+S", press("s", "KeyS", "c"), "win", true],
    ["another key with it", "Mod+S", press("S", "KeyS", "ms"), "mac", false],
    ["Option typing a symbol on a Mac", "Alt+Shift+F", press("Ï", "KeyF", "as"), "mac", true],
    ["Shift changing the symbol", "Mod+Shift+=", press("+", "Equal", "ms"), "mac", true],
    ["a plus sign", "Mod++", press("+", "BracketRight", "m"), "mac", true],
    ["Z where German has it", "Mod+Z", press("z", "KeyY", "c"), "win", true],
    ["Y where German has Z", "Mod+Z", press("y", "KeyZ", "c"), "win", false],
    ["French numbers", "Mod+0", press("à", "Digit0", "c"), "win", true],
    ["Russian letters", "Mod+C", press("с", "KeyC", "c"), "win", true],
    ["Russian б on the comma key", "Mod+,", press("б", "Comma", "m"), "mac", true],
    ["typing Polish ą with AltGr", "Mod+Alt+A", press("ą", "KeyA", "cag"), "win", false],
    ["typing German @ with AltGr", "Mod+Alt+Q", press("@", "KeyQ", "cag"), "win", false],
    ["a character AltGr types", "@", press("@", "KeyQ", "cag"), "win", true],
  ] as const)("%s", (_, keys, event, platform, expected) => {
    expect(matchesKeys(event, keys, platform)).toBe(expected);
  });

  it("writes keys as each platform does", () => {
    const of = (keys: string) =>
      (["mac", "win", "linux"] as const).map((platform) => formatKeys(keys, platform));
    expect(of("Mod+Shift+S")).toEqual(["⇧ ⌘ S", "Ctrl+Shift+S", "Ctrl+Shift+S"]);
    expect(of("Control+Alt+ArrowUp")).toEqual(["⌃ ⌥ ↑", "Ctrl+Alt+↑", "Ctrl+Alt+↑"]);
    expect(of("Meta+Escape")).toEqual(["⌘ Esc", "Win+Esc", "Super+Esc"]);
    expect(of("Space")).toEqual(["Space", "Space", "Space"]);
  });

  it("knows two ways to write the same keys", () => {
    expect(normalKeys("Shift+Cmd+k", "mac")).toBe("Mod+Shift+K");
    expect(normalKeys("Ctrl+K", "win")).toBe("Mod+K");
    expect(normalKeys("Ctrl+K", "mac")).toBe("Control+K");
    expect(sameKey("Shift+Alt+A", "Alt+Shift+a")).toBe(true);
  });
});

describe("keys a focused control uses", () => {
  const inside = (control: object, key: string, held: object = {}) => {
    const target = new EventTarget();
    let heard = 0;
    listenForKey(key, () => heard++, target);
    const event = Object.assign(new Event("keydown"), {
      key: key === "Space" ? " " : key.split("+").at(-1),
      code: key,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      ...held,
      composedPath: () => [control, target],
    });
    target.dispatchEvent(event);
    return heard;
  };
  const element = (localName: string, role?: string, more = {}) => ({
    localName,
    getAttribute: (name: string) => (name === "role" ? (role ?? null) : null),
    ...more,
  });

  it("stay with it", () => {
    expect(inside(element("div"), "Space")).toBe(1);
    expect(inside(element("button"), "Space")).toBe(0);
    expect(inside(element("button"), "W")).toBe(1);
    expect(inside(element("input", undefined, { type: "text" }), "W")).toBe(0);
    expect(inside(element("input", undefined, { type: "text", readOnly: true }), "W")).toBe(1);
    expect(inside(element("input", undefined, { type: "range" }), "ArrowLeft")).toBe(0);
    expect(inside(element("input", undefined, { type: "text" }), "Escape")).toBe(1);
    expect(inside(element("div", "menu"), "W")).toBe(0);
    expect(inside(element("textarea"), "Control+S", { ctrlKey: true, key: "s" })).toBe(1);
  });
});

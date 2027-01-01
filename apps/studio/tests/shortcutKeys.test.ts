// @vitest-environment jsdom
import { act, createElement as h, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Dialog, DialogContent, DialogTitle } from "@sprocket/ui/chrome/dialog";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import {
  addShortcutWindow,
  useKeyRecorder,
  useShortcuts,
  type Shortcut,
} from "../src/shortcuts.ts";

let root: Root;
const ran: string[] = [];

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("navigator", { userAgent: "Windows", platform: "Win32" });
  Element.prototype.getAnimations = () => [];
  Element.prototype.checkVisibility = () => true;
  ran.length = 0;
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const run = (keys: string, more: Partial<Shortcut> = {}): Shortcut => ({
  keys,
  run: () => ran.push(keys),
  ...more,
});

async function show(shortcuts: Shortcut[], children?: ReactNode) {
  const Host = () => {
    useShortcuts(shortcuts);
    return children;
  };
  await act(async () => root.render(h(Host)));
  await act(async () => void (await new Promise((done) => setTimeout(done, 40))));
}

/** Sends a key press, and says whether the browser would still use it. */
function press(key: string, code: string, held = "", on: EventTarget = document.body, more = {}) {
  const event = new KeyboardEvent("keydown", {
    key,
    code,
    ctrlKey: held.includes("c"),
    altKey: held.includes("a"),
    shiftKey: held.includes("s"),
    bubbles: true,
    cancelable: true,
    ...more,
  });
  act(() => void on.dispatchEvent(event));
  return !event.defaultPrevented;
}

const field = () => document.body.appendChild(document.createElement("input"));

describe("shortcuts on the page", () => {
  test("run once for each press, and again while they're held", async () => {
    await show([run("Mod+S")]);
    expect(press("s", "KeyS", "c")).toBe(false);
    expect(press("s", "KeyS", "c", document.body, { repeat: true })).toBe(false);
    expect(ran).toEqual(["Mod+S", "Mod+S"]);
    expect(press("s", "KeyS")).toBe(true);
  });

  test("leave typing alone", async () => {
    await show([run("Mod+S"), run("/"), run("Alt+G"), run("Escape"), run("F5")]);
    const input = field();
    expect(press("/", "Slash", "", input)).toBe(true);
    expect(press("g", "KeyG", "a", input)).toBe(true);
    press("s", "KeyS", "c", input);
    press("Escape", "Escape", "", input);
    expect(ran).toEqual(["Mod+S", "Escape"]);
    press("/", "Slash");
    expect(ran.at(-1)).toBe("/");
  });

  test("leave a list's own letters alone", async () => {
    await show([run("Shift+A"), run("Mod+B")]);
    const tree = document.body.appendChild(document.createElement("div"));
    tree.setAttribute("role", "tree");
    press("A", "KeyA", "s", tree);
    press("b", "KeyB", "c", tree);
    expect(ran).toEqual(["Mod+B"]);
  });

  test("go to the browser while they don't apply", async () => {
    let on = false;
    await show([run("Mod+F", { when: () => on })]);
    expect(press("f", "KeyF", "c")).toBe(true);
    on = true;
    expect(press("f", "KeyF", "c")).toBe(false);
    expect(ran).toEqual(["Mod+F"]);
  });

  test("don't take what AltGr types", async () => {
    await show([run("Mod+Alt+A")]);
    const typed = press("ą", "KeyA", "ca", field(), { modifierAltGraph: true });
    expect([typed, ran]).toEqual([true, []]);
    press("a", "KeyA", "ca");
    expect(ran).toEqual(["Mod+Alt+A"]);
  });

  test("a plus sign that isn't Shift and =", async () => {
    await show([run("Mod++")]);
    expect(press("+", "BracketRight", "c")).toBe(false);
    expect(ran).toEqual(["Mod++"]);
  });

  test("a changed key replaces the old one", async () => {
    await show([run("Mod+S")]);
    await show([run("Mod+Shift+S")]);
    expect(press("s", "KeyS", "c")).toBe(true);
    press("S", "KeyS", "cs");
    expect(ran).toEqual(["Mod+Shift+S"]);
  });

  test("work in another window of the editor", async () => {
    await show([run("Mod+S"), run("/")]);
    const frame = document.body.appendChild(document.createElement("iframe"));
    const doc = frame.contentDocument!;
    const stop = addShortcutWindow(doc);
    press("s", "KeyS", "c", doc.body);
    expect(ran).toEqual(["Mod+S"]);
    stop();
    press("s", "KeyS", "c", doc.body);
    expect(ran).toEqual(["Mod+S"]);
  });
});

test("an open dialog pauses them, and keeps the browser's own away", async () => {
  const dialog = h(
    Dialog,
    { open: true },
    h(DialogContent, null, h(DialogTitle, null, "Export"), h("input", { id: "name" })),
  );
  await show([run("Mod+S"), run("Mod+A"), run("Mod+=", { inDialogs: true })], dialog);
  const input = document.querySelector("#name")!;
  expect(press("s", "KeyS", "c", input)).toBe(false);
  expect(press("a", "KeyA", "c", input)).toBe(true);
  expect(ran).toEqual([]);
  press("=", "Equal", "c", input);
  expect(ran).toEqual(["Mod+="]);
});

test("a recorder keeps the keys from everything else, and their repeats", async () => {
  const heard: string[] = [];
  let recorder!: ReturnType<typeof useKeyRecorder>;
  const Host = () => {
    useShortcuts([run("Mod+K")]);
    recorder = useKeyRecorder({
      onRecord: (keys) => heard.push(keys),
      problem: (keys) => (keys === "Mod+J" ? "Taken" : undefined),
      onProblem: (problem) => heard.push(problem),
      onCancel: () => heard.push("canceled"),
    });
    return null;
  };
  await act(async () => root.render(h(Host)));
  act(() => recorder.record());
  press("Control", "ControlLeft", "c");
  press("j", "KeyJ", "c");
  press("k", "KeyK", "c");
  press("k", "KeyK", "c", document.body, { repeat: true });
  expect(heard).toEqual(["Taken", "Mod+K"]);
  expect(ran).toEqual([]);
  window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyK" }));
  press("k", "KeyK", "c");
  expect(ran).toEqual(["Mod+K"]);
  act(() => recorder.record());
  press("Escape", "Escape");
  expect(heard.at(-1)).toBe("canceled");
});

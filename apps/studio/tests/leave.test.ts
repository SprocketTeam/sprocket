import { keyProblem, matchesKeys } from "@sprocket/lang";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { mayLoseWork, settleSave } from "../src/editor/projects/leave.ts";
import { navShortcuts } from "../src/editor/shell/navKeys.ts";
import { sampleProject } from "../src/project/sample.ts";
import { store } from "../src/project/store.ts";

describe("leaving the page", () => {
  afterEach(() => vi.restoreAllMocks());

  test("asks only when something could be lost", () => {
    expect(mayLoseWork({ stored: true })).toBe(false);
    expect(mayLoseWork({ stored: false })).toBe(true);
    expect(mayLoseWork({ stored: true, fileBehind: "Crew.sprocket" })).toBe(true);
  });

  test("a pending save is finished instead of asked about", () => {
    store.openWorkspace("leave-test-pending", sampleProject);
    const secure = vi.spyOn(store, "secure").mockReturnValue({ ok: true, at: 1 });
    expect(settleSave()).toEqual({ stored: true });
    expect(secure).toHaveBeenCalledOnce();
  });

  test("a failed save means work could be lost", () => {
    store.openWorkspace("leave-test-failed", sampleProject);
    vi.spyOn(store, "secure").mockReturnValue({ ok: false, error: new Error("Full") });
    expect(mayLoseWork(settleSave())).toBe(true);
  });
});

const press = (
  key: string,
  mods: Partial<Record<"meta" | "ctrl" | "alt" | "shift", boolean>> = {},
) =>
  ({
    key,
    code: "",
    metaKey: !!mods.meta,
    ctrlKey: !!mods.ctrl,
    altKey: !!mods.alt,
    shiftKey: !!mods.shift,
    type: "keydown",
  }) as KeyboardEvent;

const prevented = (platform: "mac" | "win", event: KeyboardEvent) =>
  navShortcuts(platform).find((s) => matchesKeys(event, s.keys, platform));

describe("browser shortcuts", () => {
  test("every shortcut is a real hotkey", () => {
    for (const platform of ["mac", "win", "linux"] as const)
      for (const { keys } of navShortcuts(platform)) expect(keyProblem(keys)).toBeUndefined();
  });

  test("prevents back and forward on a Mac", () => {
    expect(prevented("mac", press("[", { meta: true }))?.action).toBe("Back");
    expect(prevented("mac", press("]", { meta: true }))?.action).toBe("Forward");
    expect(prevented("mac", press("ArrowLeft", { meta: true }))?.action).toBe("Back");
  });

  test("prevents back and forward on Windows and Linux", () => {
    expect(prevented("win", press("ArrowLeft", { alt: true }))?.action).toBe("Back");
    expect(prevented("win", press("ArrowRight", { alt: true }))?.action).toBe("Forward");
  });

  test("leaves reload, shortcuts pages can't stop, and everyday editing keys alone", () => {
    for (const key of ["r", "w", "t", "q", "n"])
      expect(prevented("mac", press(key, { meta: true }))).toBeUndefined();
    expect(prevented("mac", press("R", { meta: true, shift: true }))).toBeUndefined();
    expect(prevented("win", press("r", { ctrl: true }))).toBeUndefined();
    expect(prevented("win", press("F5"))).toBeUndefined();
    expect(prevented("win", press("w", { ctrl: true }))).toBeUndefined();
    expect(prevented("mac", press("ArrowLeft", { alt: true }))).toBeUndefined();
    expect(prevented("win", press("ArrowLeft", { ctrl: true }))).toBeUndefined();
    expect(prevented("mac", press("r"))).toBeUndefined();
  });

  test("keys that move the cursor still work in text", () => {
    const inText = navShortcuts("mac")
      .filter((s) => s.inText)
      .map((s) => s.keys);
    expect(inText).toEqual(["Meta+ArrowLeft", "Meta+ArrowRight", "Backspace"]);
  });
});

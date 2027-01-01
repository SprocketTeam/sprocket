// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { preferencesFrom } from "../src/preferences.ts";
import { SAVED } from "./savedKeybindings.ts";

const KEY = "sprocket:settings";

/** What another tab does: writes, and the browser tells this one. */
function elsewhere(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
  window.dispatchEvent(Object.assign(new Event("storage"), { key, storageArea: localStorage }));
}

test("a cookie that's missing or wrong falls back", () => {
  const theme = () => preferencesFrom().colorScheme.get().value;
  expect(theme()).toBe("system");
  document.cookie = "sprocket-theme=purple";
  expect(theme()).toBe("system");
  document.cookie = "sprocket-theme=light";
  expect(theme()).toBe("light");
});

describe("saved settings", () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    window.matchMedia = ((media: string) => ({
      media,
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as never;
  });

  test("load, and save in the same place", async () => {
    const { STORED_VERSION } = await import("../src/settings/schema.ts");
    localStorage.setItem(
      KEY,
      JSON.stringify({ version: STORED_VERSION, values: { "appearance.theme": "light" } }),
    );
    const { getSetting, setSetting } = await import("../src/settings.ts");
    expect(getSetting("appearance.theme")).toBe("light");
    setSetting("accessibility.reduceMotion", true);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({
      version: STORED_VERSION,
      values: { "appearance.theme": "light", "accessibility.reduceMotion": true },
    });
  });

  test("follow another tab, so an old one never saves over them", async () => {
    const { STORED_VERSION: version } = await import("../src/settings/schema.ts");
    const settings = await import("../src/settings.ts");
    const heard: boolean[] = [];
    settings.onSettingsChange(() => heard.push(settings.changedInAnotherTab()));
    elsewhere(KEY, { version, values: { "appearance.theme": "light" } });
    settings.setSetting("accessibility.reduceMotion", true);
    expect(heard).toEqual([true, false]);
    expect(JSON.parse(localStorage.getItem(KEY)!).values).toEqual({
      "appearance.theme": "light",
      "accessibility.reduceMotion": true,
    });
  });

  test("keep the keys that were changed", async () => {
    localStorage.setItem("sprocket:keybindings", JSON.stringify(SAVED));
    const { getKeybindings, hotkeysFor } = await import("../src/settings/keybindings.ts");
    expect(getKeybindings()).toEqual(SAVED);
    expect(hotkeysFor("file.save", ["Mod+S"])).toEqual([]);
    expect(hotkeysFor("view.zoomOut", ["Mod+-"])).toEqual(["Mod+-"]);
  });

  test("keyboard shortcuts follow another tab too", async () => {
    const { getKeybindings, setKeybindings } = await import("../src/settings/keybindings.ts");
    elsewhere("sprocket:keybindings", { run: ["F6"] });
    expect(getKeybindings()).toEqual({ run: ["F6"] });
    setKeybindings({});
    expect(localStorage.getItem("sprocket:keybindings")).toBeNull();
  });
});

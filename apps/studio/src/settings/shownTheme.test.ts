import { expect, test } from "vite-plus/test";
import { applyLocks } from "./locks.ts";
import { DEFAULTS, type SettingValues } from "./schema.ts";
import { shownEditorTheme, shownHighContrast, shownKind, type ThemeValues } from "./shownTheme.ts";

const values = (patch: Partial<ThemeValues>): ThemeValues => ({
  "appearance.theme": "system",
  "appearance.lightTheme": "light",
  "appearance.darkTheme": "dark",
  "appearance.customThemes": [],
  ...patch,
});

test("a fixed mode ignores the system; Auto follows it", () => {
  expect(shownKind("light", true)).toBe("light");
  expect(shownKind("dark", false)).toBe("dark");
  expect(shownKind("system", true)).toBe("dark");
  expect(shownKind("system", false)).toBe("light");
});

test("high contrast is the shown mode's theme, not the other one's", () => {
  const lightHc = values({ "appearance.theme": "light", "appearance.lightTheme": "hc-light" });
  expect(shownHighContrast(lightHc, true)).toBe(true);
  expect(shownHighContrast({ ...lightHc, "appearance.theme": "dark" }, false)).toBe(false);
  const systemHcDark = values({ "appearance.darkTheme": "hc-dark" });
  expect(shownHighContrast(systemHcDark, true)).toBe(true);
  expect(shownHighContrast(systemHcDark, false)).toBe(false);
});

test("a theme of the other kind falls back to the mode's built-in", () => {
  const wrong = values({ "appearance.theme": "light", "appearance.lightTheme": "hc-dark" });
  expect(shownEditorTheme(wrong, false).id).toBe("light");
  expect(shownHighContrast(wrong, false)).toBe(false);
});

test("the accent locks only while the shown theme is high contrast", () => {
  const settings = (patch: Partial<SettingValues>): SettingValues => ({
    ...DEFAULTS,
    "appearance.accent": "green",
    ...patch,
  });
  const lightHc = settings({ "appearance.theme": "light", "appearance.lightTheme": "hc-light" });
  expect(applyLocks(lightHc, { systemDark: false })["appearance.accent"]).toBe("multicolor");
  const pickedDark = { ...lightHc, "appearance.darkTheme": "dark" };
  expect(applyLocks(pickedDark, { systemDark: true })["appearance.accent"]).toBe("multicolor");
  const shownDark = { ...lightHc, "appearance.theme": "dark" as const };
  expect(applyLocks(shownDark, { systemDark: false })["appearance.accent"]).toBe("green");
});

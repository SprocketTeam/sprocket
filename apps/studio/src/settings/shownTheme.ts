// Pure: which mode and editor theme are on screen, from saved settings and the system's scheme.

import type { SettingValues } from "./schema.ts";
import { findEditorTheme, type EditorTheme, type ThemeKind } from "./themes.ts";

export const DARK_QUERY = "(prefers-color-scheme: dark)";

export type ThemeValues = Pick<
  SettingValues,
  "appearance.theme" | "appearance.lightTheme" | "appearance.darkTheme" | "appearance.customThemes"
>;

export const shownKind = (
  mode: SettingValues["appearance.theme"],
  systemDark: boolean,
): ThemeKind => (mode === "dark" || (mode === "system" && systemDark) ? "dark" : "light");

export function shownEditorTheme(v: ThemeValues, systemDark: boolean): EditorTheme {
  const kind = shownKind(v["appearance.theme"], systemDark);
  const id = v[kind === "dark" ? "appearance.darkTheme" : "appearance.lightTheme"];
  return findEditorTheme(id, kind, v["appearance.customThemes"]);
}

export const shownHighContrast = (v: ThemeValues, systemDark: boolean) =>
  !!shownEditorTheme(v, systemDark).highContrast;

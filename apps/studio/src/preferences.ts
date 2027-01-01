import { createColorScheme, createCookieStorage, createPreference } from "@ui-sdk/core";

/**
 * What the page needs before it can be drawn. Settings hold what people chose, and these keep a copy
 * in cookies, so the server renders <html> with it and nothing changes the page before it hydrates.
 */
export function preferencesFrom(cookie?: string | null) {
  const saved = (name: string) => createCookieStorage(name, { cookie });
  return {
    colorScheme: createColorScheme({ global: true, storage: saved("sprocket-theme") }),
    /** The Blockly theme to start with. "auto" follows the color scheme. */
    blocks: createPreference({
      values: ["auto", "dark", "colorful"],
      defaultValue: "auto",
      attribute: "data-block-theme",
      global: true,
      storage: saved("sprocket-blocks"),
    }),
    /** "system" until the studio has run once. */
    motion: createPreference({
      values: ["system", "reduce", "full"],
      defaultValue: "system",
      attribute: "data-motion",
      global: true,
      storage: saved("sprocket-motion"),
    }),
  };
}

/** This browser's. The server makes its own for each request. */
export const preferences = preferencesFrom();

export const systemIsDark = () => preferences.colorScheme.get().system === "dark";

/** Hears the system change between light and dark. */
export function onSystemScheme(listener: () => void) {
  let last = systemIsDark();
  return preferences.colorScheme.subscribe(() => {
    if (systemIsDark() === last) return;
    last = systemIsDark();
    listener();
  });
}

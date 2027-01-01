import { afterEach, expect, test } from "vite-plus/test";
import {
  clearProjectValues,
  getSetting,
  getSettings,
  onSaveProjectValues,
  setForProject,
  setProjectValues,
  setSetting,
  setSettings,
} from "../src/settings.ts";
import { PROJECT_SETTING_IDS, SETTINGS, type SettingId } from "../src/settings/schema.ts";

onSaveProjectValues(setProjectValues);
afterEach(() => {
  setProjectValues(undefined);
  setSettings({ "editor.splitViews": false, "scene.snapStep": 10 });
});

test("a project's setting goes over yours, and clearing it gives yours back", () => {
  setForProject("editor.splitViews", true);
  expect(getSetting("editor.splitViews")).toBe(true);
  expect(getSettings()["editor.splitViews"]).toBe(false);
  clearProjectValues();
  expect(getSetting("editor.splitViews")).toBe(false);
});

test("a command changes a setting where it's set", () => {
  setForProject("scene.snapStep", 32);
  setSetting("scene.snapStep", 16);
  expect(getSetting("scene.snapStep")).toBe(16);
  expect(getSettings()["scene.snapStep"]).toBe(10);
  setForProject("scene.snapStep", undefined);
  setSetting("scene.snapStep", 20);
  expect(getSettings()["scene.snapStep"]).toBe(20);
});

test("a project can't set what's private or dangerous, or a value that doesn't fit", () => {
  setProjectValues({
    "cloud.upload": "auto",
    "extensions.allowOutside": true,
    "account.syncSettings": false,
    "run.safetyLimits": false,
    "browser.confirmClose": false,
    "scene.snapStep": -5,
    "editor.splitViews": "yes",
    "scene.snapGrid": true,
  });
  expect(getSetting("cloud.upload")).toBe("manual");
  expect(getSetting("extensions.allowOutside")).toBe(false);
  expect(getSetting("account.syncSettings")).toBe(true);
  expect(getSetting("run.safetyLimits")).toBe(true);
  expect(getSetting("browser.confirmClose")).toBe(true);
  expect(getSetting("scene.snapStep")).toBe(10);
  expect(getSetting("editor.splitViews")).toBe(false);
  expect(getSetting("scene.snapGrid")).toBe(true);
});

test("the allowlist leaves out accounts, the cloud, the browser, and extensions", () => {
  const ids: readonly SettingId[] = PROJECT_SETTING_IDS;
  for (const id of ids) {
    expect(SETTINGS[id].section).toBe("general");
    expect(id).not.toMatch(/^(account|cloud|browser|extensions|desktop|notifications)\./);
  }
});

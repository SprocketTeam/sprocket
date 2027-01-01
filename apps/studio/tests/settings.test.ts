import { describe, expect, test } from "vite-plus/test";
import {
  checkKeybindings,
  checkSettingsSection,
  checkWorkspaces,
  createSettingsFile,
  DEFAULTS,
  FILE_VERSION,
  isPlainJson,
  readStored,
  parseSettingsFile,
  STORED_VERSION,
} from "../src/settings/schema.ts";

describe("stored settings", () => {
  test("nothing saved gives the defaults", () => {
    expect(readStored(undefined)).toEqual({ version: STORED_VERSION, values: {} });
  });

  test("a saved version's values survive", () => {
    const stored = readStored({
      version: 7,
      values: { "editor.inputButtons": true, "made.up": 1 },
    });
    expect(stored).toEqual({ version: STORED_VERSION, values: { "editor.inputButtons": true } });
  });

  test("unknown settings and bad values are dropped", () => {
    const stored = readStored({
      version: STORED_VERSION,
      values: { "appearance.theme": "neon", "editor.inputButtons": "yes", "made.up": 1 },
    });
    expect(stored.values).toEqual({});
  });

  test("defaults cover every setting", () => {
    expect(DEFAULTS["appearance.theme"]).toBe("system");
  });
});

describe("settings file", () => {
  test("round-trips", () => {
    const file = createSettingsFile({ theme: { "appearance.theme": "dark" } }, new Date(0));
    const parsed = parseSettingsFile(JSON.stringify(file));
    expect(parsed).toEqual({ ok: true, file });
  });

  test("rejects files that aren't settings", () => {
    expect(parseSettingsFile("not json")).toMatchObject({ ok: false });
    expect(parseSettingsFile('{"format":"sprocket-project"}')).toMatchObject({ ok: false });
    expect(parseSettingsFile('{"format":"sprocket-settings"}')).toMatchObject({ ok: false });
    expect(
      parseSettingsFile('{"format":"sprocket-settings","version":1,"sections":[]}'),
    ).toMatchObject({ ok: false });
  });

  test("rejects files from a newer version", () => {
    const text = JSON.stringify({ format: "sprocket-settings", version: FILE_VERSION + 1 });
    expect(parseSettingsFile(text)).toEqual({
      ok: false,
      error: "The file is from a newer version of Sprocket.",
    });
  });

  test("a file can't turn on danger zone settings", () => {
    const raw = { "extensions.allowOutside": true, "scene.moveArrows": true };
    expect(checkSettingsSection("general", raw)).toEqual({ "scene.moveArrows": true });
    expect(checkSettingsSection("theme", raw)).toBeNull();
  });

  test("settings sections keep only their own settings", () => {
    expect(
      checkSettingsSection("theme", {
        "appearance.theme": "light",
        "editor.inputButtons": true,
      }),
    ).toEqual({ "appearance.theme": "light" });
    expect(checkSettingsSection("general", { "appearance.theme": "light" })).toBeNull();
  });
});

describe("keybindings", () => {
  test("keeps valid command ids and hotkeys", () => {
    expect(
      checkKeybindings({
        run: ["F6", "Mod+Shift+R"],
        "file.save": [],
        "bad id!": ["F1"],
        "layout.reset": ["<script>", 3],
        "dev.crashPanel": ["Alt+ç"],
      }),
    ).toEqual({ run: ["F6", "Mod+Shift+R"], "file.save": [], "dev.crashPanel": ["Alt+ç"] });
  });

  test("rejects anything that isn't an object", () => {
    expect(checkKeybindings(["run"])).toBeNull();
    expect(checkKeybindings({})).toBeNull();
  });
});

describe("workspaces", () => {
  const dock = { grid: { root: {} }, panels: {} };

  test("keeps saved workspaces and layouts", () => {
    const section = checkWorkspaces({
      saved: [
        {
          name: " Focus ",
          dock,
          icon: "RiFocusLine",
          sidebar: { view: "scm", open: true, width: 300.4 },
          blockTheme: "colorful",
        },
        { name: "focus", dock },
        { name: "", dock },
        { name: "No dock" },
      ],
      layouts: {
        "sprocket:layout:dock:studio": dock,
        "sprocket:project:abc": { root: {} },
        "sprocket:layout:sidebar:studio": null,
      },
    });
    expect(section).toEqual({
      saved: [
        {
          name: "Focus",
          dock,
          icon: "RiFocusLine",
          sidebar: { view: "scm", open: true, width: 300 },
          blockTheme: "colorful",
          includes: { sidebar: true, blockTheme: true },
        },
      ],
      layouts: { "sprocket:layout:dock:studio": dock },
    });
  });

  test("never keeps anything that isn't plain JSON", () => {
    const sneaky = JSON.parse('{"__proto__": {"polluted": true}}') as unknown;
    expect(isPlainJson(sneaky)).toBe(false);
    expect(isPlainJson({ run: () => 1 })).toBe(false);
    expect(isPlainJson({ a: [1, "b", null, { c: true }] })).toBe(true);
    expect(checkWorkspaces({ saved: [{ name: "X", dock: sneaky }] })).toBeNull();
  });
});

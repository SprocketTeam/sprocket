import { afterAll, beforeAll, describe, expect, test, vi } from "vite-plus/test";
import { COPYRIGHT, LICENSE, OTHER_LICENSES, VERSION } from "../src/desktop/aboutInfo.ts";
import { toAccelerator } from "../src/desktop/accelerator.ts";
import { COMMANDS, defaultHotkeys, hotkeysOf } from "../src/editor/shell/commands.ts";

import { buildMenu, preferencesItems } from "../src/desktop/menuModel.ts";
import type { MenuContext, MenuNode } from "../src/desktop/menuModel.ts";

test("About has the repository's license and Remix Icon's", () => {
  expect(LICENSE).toContain("MIT License");
  expect(COPYRIGHT).toMatch(/^Copyright \(c\) \d{4} /);
  expect(OTHER_LICENSES.map((l) => l.name)).toContain("Remix Icon");
  expect(OTHER_LICENSES.every((l) => l.url.startsWith("https://"))).toBe(true);
  expect(VERSION).toMatch(/^\d+\.\d+\.\d+/);
});

describe("toAccelerator", () => {
  test("maps TanStack modifiers to Tauri's", () => {
    expect(toAccelerator("Mod+Shift+E")).toBe("CmdOrCtrl+Shift+E");
    expect(toAccelerator("Mod+,")).toBe("CmdOrCtrl+,");
    expect(toAccelerator("Mod+Alt+a")).toBe("CmdOrCtrl+Alt+A");
    expect(toAccelerator("Control+Space")).toBe("Ctrl+Space");
    expect(toAccelerator("Mod+Enter")).toBe("CmdOrCtrl+Enter");
  });

  test("keeps function keys without modifiers", () => {
    expect(toAccelerator("F5")).toBe("F5");
    expect(toAccelerator("Shift+F5")).toBe("Shift+F5");
  });

  test("leaves keys a text field or Blockly needs to the page", () => {
    expect(toAccelerator("D")).toBeUndefined();
    expect(toAccelerator("/")).toBeUndefined();
    expect(toAccelerator("Delete")).toBeUndefined();
    expect(toAccelerator("Shift+A")).toBeUndefined();
    expect(toAccelerator(undefined)).toBeUndefined();
  });
});

describe("keybindings", () => {
  const back = COMMANDS.find((c) => c.id === "nav.back")!;

  test("a per-platform binding resolves for this platform", () => {
    const mac = navigator.userAgent.includes("Mac");
    expect(defaultHotkeys(back)).toEqual([mac ? "Control+-" : "Alt+ArrowLeft"]);
  });

  test("a person's own keys replace the defaults", () => {
    expect(hotkeysOf(back, { "nav.back": ["Mod+["] })).toEqual(["Mod+["]);
    expect(hotkeysOf(back, { "nav.back": [] })).toEqual([]);
  });
});

const context: MenuContext = {
  bindings: {},
  textFocus: false,
  recent: [{ id: "a", name: "First" }],
  openPalette: () => {},
};

// Each target keeps one command the other has no use for.
const ONE_SIDED = ["desktop.open", "settings.open"];

function ids(nodes: MenuNode[]): string[] {
  return nodes.flatMap((n) =>
    n.kind === "submenu" ? [n.id, ...ids(n.items)] : n.kind === "native" ? [] : [n.id],
  );
}

describe("buildMenu", () => {
  let mac: MenuNode[] = [];
  let web: MenuNode[] = [];

  beforeAll(() => {
    // Some `when` checks look at the focused element.
    vi.stubGlobal("document", { activeElement: null });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    mac = buildMenu(context, { platform: "mac" });
    web = buildMenu(context, { platform: "web" });
  });
  afterAll(() => vi.unstubAllGlobals());

  test("the web menubar has no app or Window menu", () => {
    expect(mac.map((m) => (m.kind === "submenu" ? m.id : ""))).toEqual([
      "app",
      "file",
      "edit",
      "view",
      "go",
      "menu.run",
      "scene",
      "extensions",
      "window",
      "menu.help",
    ]);
    expect(web.map((m) => (m.kind === "submenu" ? m.id : ""))).toEqual([
      "file",
      "edit",
      "view",
      "go",
      "menu.run",
      "scene",
      "extensions",
      "menu.help",
    ]);
  });

  test("shared menus list the same commands in the same order", () => {
    for (const menu of web) {
      const twin = mac.find((m) => m.kind === "submenu" && m.id === (menu as { id: string }).id);
      expect(twin).toBeDefined();
      expect(ids([menu]).length).toBeGreaterThan(1);
      const keep = (id: string) => !ONE_SIDED.includes(id);
      expect(ids([menu]).filter(keep)).toEqual(ids([twin!]).filter(keep));
    }
  });

  test("the Preferences menu starts like the macOS Sprocket menu", () => {
    const app = mac.find((m) => m.kind === "submenu" && m.id === "app")!;
    const prefs = ids(preferencesItems(context)).filter((id) => id !== "app.about");
    expect(prefs.slice(0, 4)).toEqual([
      "settings.open",
      "settings.keybindings",
      "panel.extensions",
      "app.appearance",
    ]);
    expect(prefs).not.toContain("app.signIn");
    expect(ids([app]).slice(1, prefs.length + 1)).toEqual(prefs);
    expect(ids([app]).at(-1)).toBe("app.quit");
  });

  test("menu items are commands, so the palette and Keyboard Shortcuts have them too", () => {
    const known = new Set(COMMANDS.map((c) => c.id));
    // Lists that change, headings, and what the desktop app does itself.
    const other =
      /^(file\.(recent|import)|view\.(closed|palette|fullscreen)|scene\.switch|ext)[.:]?/;
    const items = (nodes: MenuNode[]): string[] =>
      nodes.flatMap((n) =>
        n.kind === "submenu" ? items(n.items) : n.kind === "item" ? [n.id] : [],
      );
    const missing = items([...mac, ...web]).filter((id) => !known.has(id) && !other.test(id));
    expect([...new Set(missing)].toSorted()).toEqual([
      "app.appearanceSettings",
      "app.quit",
      "view.appearanceSettings",
    ]);
  });

  test("Go holds navigation, and View doesn't", () => {
    const menu = (id: string) => ids(web.filter((m) => m.kind === "submenu" && m.id === id));
    const go = ["nav.back", "nav.forward", "nav.recent", "palette.files", "scene.switch"];
    for (const id of go) {
      expect(menu("go")).toContain(id);
      expect(menu("view")).not.toContain(id);
      expect(menu("scene")).not.toContain(id);
    }
    expect(menu("go")).toEqual(expect.arrayContaining(["tab.next", "problem.next"]));
  });
});

test("the desktop build's stand-in has everything that's imported from Cloudflare", async () => {
  const sources = import.meta.glob<string>("../src/**/*.ts", {
    query: "?raw",
    import: "default",
    eager: true,
  });
  const imported = Object.values(sources).flatMap((source) =>
    [...source.matchAll(/import \{([^}]+)\} from "cloudflare:workers"/g)].flatMap(([, names]) =>
      names!.split(",").map((name) => name.trim()),
    ),
  );
  const standIn = await import("../src/account/noWorker.ts");
  expect(imported).toContain("waitUntil");
  expect(Object.keys(standIn)).toEqual(expect.arrayContaining([...new Set(imported)]));
});

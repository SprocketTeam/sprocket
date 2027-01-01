import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { commandAllowed, mergeFeatures, panelAllowed, parseProjectWorkspace } from "@sprocket/lang";

const data = new Map<string, string>();
const storage = new Proxy(
  {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  },
  {
    // `Object.keys(localStorage)` lists what's stored.
    ownKeys: () => [...data.keys()],
    getOwnPropertyDescriptor: (_, key) =>
      data.has(String(key)) ? { enumerable: true, configurable: true } : undefined,
  },
);
vi.stubGlobal("localStorage", storage);

const LAYOUT = "sprocket:layout:dock:project:1";
const MINE = { name: "Mine", dock: {}, includes: { sidebar: false, blockTheme: false } };

/** The studio as it starts with what's in storage now. */
async function open() {
  vi.resetModules();
  const workspaces = await import("../src/editor/shell/workspaces.ts");
  const { getSetting, ownSetting, setSetting } = await import("../src/settings.ts");
  return { ...workspaces, getSetting, ownSetting, setSetting };
}

beforeEach(() => data.clear());

describe("Basic and Advanced", () => {
  test("someone new starts in Basic, and stays there after arranging panels", async () => {
    expect((await open()).currentWorkspace().name).toBe("Basic");
    data.set(LAYOUT, "{}");
    expect((await open()).currentWorkspace().name).toBe("Basic");
  });

  test("someone with a layout or a workspace keeps what they have", async () => {
    data.set(LAYOUT, "{}");
    expect((await open()).currentWorkspace()).toMatchObject({ name: "Advanced", features: {} });
    data.clear();
    data.set("sprocket:workspaces", JSON.stringify([MINE]));
    data.set("sprocket:workspace", JSON.stringify({ saved: "Mine" }));
    const studio = await open();
    expect(studio.currentWorkspace()).toMatchObject({ kind: "saved", name: "Mine" });
    expect(studio.builtInWorkspace()).toBe("advanced");
    expect(studio.ownSetting("editor.splitViews")).toBe(false);
  });

  test("Basic leaves out three panels and their commands, and is one view", async () => {
    const studio = await open();
    studio.setSetting("editor.splitViews", true);
    studio.setBuiltInWorkspace("basic");
    const { features } = studio.currentWorkspace();
    expect(["signals", "mixer", "debugger"].some((p) => panelAllowed(features, p))).toBe(false);
    expect(
      ["scene", "inspector", "assets", "some.ext/panel"].every((p) => panelAllowed(features, p)),
    ).toBe(true);
    expect(commandAllowed(features, "panel.mixer")).toBe(false);
    expect(commandAllowed(features, "debug.continue")).toBe(true);
    // Only Advanced picks what goes in a commit.
    expect(commandAllowed(features, "git.stageAll")).toBe(false);
    expect(studio.getSetting("editor.splitViews")).toBe(false);
  });

  test("going to Advanced from Basic separates Scene and Game, only the first time", async () => {
    const studio = await open();
    studio.setBuiltInWorkspace("advanced");
    expect(studio.getSetting("editor.splitViews")).toBe(true);
    studio.setSetting("editor.splitViews", false);
    studio.setBuiltInWorkspace("basic");
    studio.setBuiltInWorkspace("advanced");
    expect(studio.getSetting("editor.splitViews")).toBe(false);
    expect((await open()).currentWorkspace().name).toBe("Advanced");
  });

  test("someone who had Advanced keeps one view after trying Basic", async () => {
    data.set(LAYOUT, "{}");
    const studio = await open();
    studio.setBuiltInWorkspace("basic");
    const later = await open();
    expect(later.currentWorkspace().name).toBe("Basic");
    later.setBuiltInWorkspace("advanced");
    expect(later.getSetting("editor.splitViews")).toBe(false);
  });

  test("a workspace named Basic from before keeps its name", async () => {
    data.set("sprocket:workspaces", JSON.stringify([{ ...MINE, name: "Basic" }]));
    const studio = await open();
    expect(studio.workspaceNameTaken("Basic", "Basic")).toBe(false);
    expect(studio.workspaceNameTaken("advanced")).toBe(true);
  });
});

test("an extension's workspace can leave panels out too", () => {
  const read = parseProjectWorkspace({ hidePanels: ["mixer", "a b", 1] })!;
  expect(read.hidePanels).toEqual(["mixer"]);
  const both = mergeFeatures({ panels: ["scene", "mixer"] }, read);
  expect(panelAllowed(both, "scene")).toBe(true);
  expect(panelAllowed(both, "mixer")).toBe(false);
  expect(panelAllowed(both, "assets")).toBe(false);
});

// @vitest-environment jsdom
import { createDockview, type DockviewApi } from "dockview-react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

vi.hoisted(() => {
  const list = { matches: false, addEventListener() {}, removeEventListener() {} };
  Object.assign(globalThis, {
    matchMedia: () => list,
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
});

import {
  attachBar,
  attachDock,
  detachBar,
  dockApis,
  layoutKey,
  openScript,
  openSettings,
  scriptPanelId,
  showPanel,
} from "../src/editor/shell/dock/dock.ts";
import { state } from "../src/editor/shell/dock/state.ts";
import { viewMode } from "../src/editor/scene/viewMode.ts";
import { bottomBar } from "../src/editor/shell/bar.ts";
import { openBuiltIn, openSaved } from "../src/editor/shell/workspaceMenu.ts";
import {
  currentWorkspace,
  getWorkspace,
  removeWorkspace,
  saveWorkspace,
  type SavedWorkspace,
} from "../src/editor/shell/workspaces.ts";
import { allScripts, type Project } from "../src/project/model.ts";
import { store } from "../src/project/store.ts";
import { TEMPLATES } from "../src/project/templates.ts";
import { setSetting } from "../src/settings.ts";

let open: DockviewApi[] = [];
let disposed: string[] = [];
// Made again, a template has other ids.
const projects = new Map<string, Project>();

const make = () => {
  const box = document.body.appendChild(document.createElement("div"));
  const api = createDockview(box, {
    createComponent: ({ id }) => ({
      element: document.createElement("div"),
      init() {},
      dispose: () => void disposed.push(id),
    }),
    createTabComponent: () => ({ element: document.createElement("div"), init() {} }),
  });
  open.push(api);
  api.layout(1000, 600);
  return api;
};

function mount(workspace: string, type: "app" | "game" = "game") {
  state.detach?.();
  const { bottom, right } = dockApis();
  if (bottom) detachBar("bottom", bottom);
  if (right) detachBar("right", right);
  for (const api of open) api.dispose();
  open = [];
  const template = TEMPLATES.find((t) => {
    const project = t.make();
    return project.type === type && allScripts(project).length > 2;
  })!;
  const project = projects.get(workspace) ?? template.make();
  projects.set(workspace, project);
  store.openWorkspace(workspace, () => project);
  bottomBar.start(layoutKey("bottom"), true);
  attachDock(make());
  attachBar("bottom", make());
  attachBar("right", make());
  disposed = [];
}

const main = () => dockApis().main!;
const tabs = () => main().panels.map((p) => p.id);
const groups = () => main().groups.map((g) => g.panels.map((p) => p.id));
const settle = () => new Promise((done) => setTimeout(done, 0));
const scripts = () => allScripts(store.state.project).map((r) => r.script.id);
const custom = (extra: Partial<SavedWorkspace> = {}): SavedWorkspace => ({
  name: "Mine",
  dock: {},
  includes: { sidebar: false, blockTheme: false },
  ...extra,
});

let count = 0;
let at = "";
beforeEach(() => {
  at = `keep-${++count}`;
  openBuiltIn("advanced");
  removeWorkspace("Mine");
  setSetting("editor.splitViews", true);
  viewMode.set("edit");
});
afterEach(() => state.detach?.());

describe("keep open editors", () => {
  test("Advanced to Basic keeps the scripts mounted, their groups, and the active tab", () => {
    mount(at);
    const [a, b] = scripts();
    openScript(a!);
    openScript(b!);
    main()
      .getPanel(scriptPanelId(b!))!
      .api.moveTo({ group: main().activeGroup!, position: "right" });
    openSettings();
    openScript(a!);
    openBuiltIn("basic");
    expect(currentWorkspace().name).toBe("Basic");
    expect(tabs()).toEqual(expect.arrayContaining(["settings", scriptPanelId(a!)]));
    const apart = groups();
    expect(apart.find((g) => g.includes(scriptPanelId(b!)))).not.toContain(scriptPanelId(a!));
    expect(main().activePanel?.id).toBe(scriptPanelId(a!));
    expect(disposed.filter((id) => id === scriptPanelId(a!) || id === scriptPanelId(b!))).toEqual(
      [],
    );
  });

  test("Scene and Game merge into the one view and come apart again, still in front", () => {
    mount(at);
    expect(tabs()).toEqual(expect.arrayContaining(["scene", "preview"]));
    main().getPanel("scene")!.api.setActive();
    openBuiltIn("basic");
    expect(tabs()).not.toContain("scene");
    expect(main().activePanel?.id).toBe("preview");
    expect(viewMode.get()).toBe("edit");
    openBuiltIn("advanced");
    expect(main().activePanel?.id).toBe("scene");
  });

  test("Game in front is the one view playing", () => {
    mount(at);
    main().getPanel("preview")!.api.setActive();
    openBuiltIn("basic");
    expect(main().activePanel?.id).toBe("preview");
    expect(viewMode.get()).toBe("play");
  });

  test("Scene goes back to the group it had, beside its neighbors", () => {
    mount(at, "app");
    const before = groups();
    expect(before.find((g) => g.includes("scene"))).not.toContain("preview");
    openBuiltIn("basic");
    openBuiltIn("advanced");
    expect(groups()).toEqual(before);
  });

  test("panels that Basic leaves out close, and Advanced gets them back", () => {
    mount(at);
    showPanel("mixer");
    openBuiltIn("basic");
    expect(dockApis().bottom!.getPanel("mixer")).toBeUndefined();
    expect(dockApis().right!.getPanel("signals")).toBeUndefined();
    openBuiltIn("advanced");
    expect(dockApis().bottom!.getPanel("mixer")).toBeDefined();
    expect(dockApis().right!.getPanel("signals")).toBeDefined();
  });

  test("a bar panel in the editor area stays with its workspace", () => {
    mount(at);
    const signals = dockApis().right!.getPanel("signals")!;
    dockApis().right!.removePanel(signals);
    main().addPanel({ id: "signals", component: "signals", title: "Signals" });
    openBuiltIn("basic");
    expect(tabs()).not.toContain("signals");
    openBuiltIn("advanced");
    expect(tabs()).toContain("signals");
    expect(dockApis().right!.getPanel("signals")).toBeUndefined();
  });

  test("each workspace has its bars open or closed", () => {
    mount(at);
    bottomBar.setOpen(false);
    openBuiltIn("basic");
    bottomBar.setOpen(true);
    openBuiltIn("advanced");
    expect(bottomBar.get().open).toBe(false);
    openBuiltIn("basic");
    expect(bottomBar.get().open).toBe(true);
  });

  test("closing a tab in one workspace closes it in the other", () => {
    mount(at);
    const [a] = scripts();
    openScript(a!);
    openBuiltIn("basic");
    main().getPanel(scriptPanelId(a!))!.api.close();
    openBuiltIn("advanced");
    expect(tabs()).not.toContain(scriptPanelId(a!));
  });

  test("another project opened after the switch still has its editors", async () => {
    mount(at);
    const [a, b] = scripts();
    openScript(a!);
    openScript(b!);
    await settle();
    mount(`${at}-other`);
    openBuiltIn("basic");
    mount(at);
    expect(tabs()).toEqual(expect.arrayContaining([scriptPanelId(a!), scriptPanelId(b!)]));
    expect(tabs()).not.toContain("scene");
    expect(main().activePanel?.id).toBe(scriptPanelId(b!));
  });

  test("a project last open before editors were remembered brings them from its other layout", async () => {
    mount(at);
    const [a] = scripts();
    openScript(a!);
    await settle();
    mount(`${at}-other`);
    openBuiltIn("basic");
    localStorage.removeItem(`sprocket:layout:editors:project:${at}`);
    mount(at);
    expect(tabs()).toContain(scriptPanelId(a!));
  });

  test("the inspected node doesn't change", () => {
    mount(at);
    const [a] = scripts();
    openScript(a!);
    main().getPanel("scene")!.api.setActive();
    const { selectedId, activeScript } = store.state;
    openBuiltIn("basic");
    openBuiltIn("advanced");
    expect(store.state).toMatchObject({ selectedId, activeScript });
  });
});

describe("custom workspaces", () => {
  test("without it, a workspace brings its tabs, and Advanced keeps those", () => {
    mount(at);
    const [a, b] = scripts();
    openScript(a!);
    openBuiltIn("basic");
    saveWorkspace(custom({ dock: main().toJSON() }));
    openScript(b!);
    openSaved("Mine");
    expect(tabs()).toContain(scriptPanelId(a!));
    expect(tabs()).not.toContain(scriptPanelId(b!));
  });

  test("with it, the tabs stay and are saved in the workspace", () => {
    mount(at);
    saveWorkspace(custom({ features: { keepOpenEditors: true, hidePanels: ["mixer"] } }));
    const [a] = scripts();
    openScript(a!);
    showPanel("mixer");
    openSaved("Mine");
    expect(tabs()).toContain(scriptPanelId(a!));
    expect(dockApis().bottom!.getPanel("mixer")).toBeUndefined();
    expect(JSON.stringify(getWorkspace("Mine")!.dock)).toContain(scriptPanelId(a!));
  });
});

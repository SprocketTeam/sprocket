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

import { closedTabs, reopenTab } from "../src/editor/shell/recentlyClosed.ts";
import { panelChoice } from "../src/editor/shell/dock/panelChoices.ts";
import {
  attachBar,
  attachDock,
  detachBar,
  dockApis,
  floatTab,
  forgetProjectLayout,
  resetLayout,
  showPanel,
} from "../src/editor/shell/dock/dock.ts";
import { state } from "../src/editor/shell/dock/state.ts";
import { filesDefaultHidden, filesShown, toggleFiles } from "../src/editor/sidebar/filesSection.ts";
import { store } from "../src/project/store.ts";
import { TEMPLATES } from "../src/project/templates.ts";

let workspaces = 0;
let open: DockviewApi[] = [];

const make = () => {
  const box = document.body.appendChild(document.createElement("div"));
  const api = createDockview(box, {
    createComponent: () => ({ element: document.createElement("div"), init() {} }),
    createTabComponent: () => ({ element: document.createElement("div"), init() {} }),
  });
  open.push(api);
  api.layout(800, 600);
  return api;
};

/** Mounts the editor's docks for a project, as opening it (again) does. */
function mount(workspace: string, type: "app" | "game") {
  state.detach?.();
  const { bottom, right } = dockApis();
  if (bottom) detachBar("bottom", bottom);
  if (right) detachBar("right", right);
  for (const api of open) api.dispose();
  open = [];
  const template = TEMPLATES.find((t) => {
    const { type: made, scenes } = t.make();
    return made === type && scenes.length > 0;
  })!;
  store.openWorkspace(workspace, template.make);
  attachDock(make());
  attachBar("bottom", make());
  attachBar("right", make());
}

const bottom = () => dockApis().bottom!;
const shows = (id: string) => !!bottom().getPanel(id);
const settle = () => new Promise((done) => setTimeout(done, 0));

let at = "";
beforeEach(() => {
  at = `choices-${++workspaces}`;
});
afterEach(() => state.detach?.());

describe("Assets in the bottom bar", () => {
  test("opens by default in a game and not in an app", () => {
    mount(at, "game");
    expect(shows("assets")).toBe(true);
    mount(`${at}-app`, "app");
    expect(shows("assets")).toBe(false);
    expect(shows("output")).toBe(true);
    expect(panelChoice("output")).toBeUndefined();
  });

  test("stays open in the app where the person opened it, and only there", async () => {
    mount(at, "app");
    showPanel("assets");
    await settle();
    mount(`${at}-other`, "app");
    expect(shows("assets")).toBe(false);
    mount(at, "app");
    expect(shows("assets")).toBe(true);
  });

  test("stays closed in a game where the person closed it, until it's reopened", async () => {
    mount(at, "game");
    bottom().getPanel("assets")!.api.close();
    await settle();
    expect(panelChoice("assets")).toBe("closed");
    mount(at, "game");
    expect(shows("assets")).toBe(false);
    reopenTab(closedTabs().find((t) => t.id === "assets")!);
    expect(panelChoice("assets")).toBe("opened");
    expect(shows("assets")).toBe(true);
  });

  test("Reset Layout and deleting the project forget the choice", () => {
    mount(at, "app");
    showPanel("assets");
    resetLayout();
    expect(shows("assets")).toBe(false);
    showPanel("assets");
    forgetProjectLayout(at);
    expect(localStorage.getItem(`sprocket:layout:choices:project:${at}`)).toBeNull();
  });
});

describe("other ways panels open and close", () => {
  test("one the studio opens itself isn't the person's choice", async () => {
    mount(at, "app");
    bottom().getPanel("output")!.api.close();
    showPanel("output", "studio");
    expect(shows("output")).toBe(true);
    expect(panelChoice("output")).toBe("closed");
    await settle();
    mount(at, "app");
    expect(shows("output")).toBe(false);
  });

  test("dragging one out of its bar is", () => {
    mount(at, "game");
    const panel = bottom().getPanel("assets")!;
    floatTab(bottom(), panel);
    expect(panelChoice("assets")).toBe("opened");
  });
});

describe("Project Files in the Explorer", () => {
  test("start hidden in a game and shown elsewhere, and each project remembers a change", () => {
    expect(filesDefaultHidden("game")).toBe(true);
    expect(filesDefaultHidden("app")).toBe(false);
    mount(at, "game");
    expect(filesShown()).toBe(false);
    toggleFiles();
    expect(filesShown()).toBe(true);
    mount(`${at}-other`, "game");
    expect(filesShown()).toBe(false);
    mount(at, "game");
    expect(filesShown()).toBe(true);
    resetLayout();
    expect(filesShown()).toBe(false);
  });
});

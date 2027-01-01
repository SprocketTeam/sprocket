// @vitest-environment jsdom
import { createDockview, type DockviewApi } from "dockview-react";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";

const screen = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const query = {
    matches: false,
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  };
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    matchMedia: () => query,
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
  return {
    phone(on: boolean) {
      query.matches = on;
      for (const l of listeners) l();
    },
  };
});

import { createBar } from "../src/editor/shell/bar.ts";
import { attachBar, attachDock, dockApis, layoutKey } from "../src/editor/shell/dock/dock.ts";
import { state } from "../src/editor/shell/dock/state.ts";
import { openBuiltIn } from "../src/editor/shell/workspaceMenu.ts";
import { Shell } from "../src/editor/shell/Shell.tsx";
import { store } from "../src/project/store.ts";
import { TEMPLATES } from "../src/project/templates.ts";
import { setSetting } from "../src/settings.ts";

const open: DockviewApi[] = [];
const make = () => {
  const api = createDockview(document.body.appendChild(document.createElement("div")), {
    createComponent: () => ({ element: document.createElement("div"), init() {} }),
    createTabComponent: () => ({ element: document.createElement("div"), init() {} }),
  });
  open.push(api);
  api.layout(1000, 600);
  return api;
};
const groups = () => dockApis().main!.groups.map((g) => g.panels.map((p) => p.id).join());
const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 400)));

afterEach(() => {
  state.detach?.();
  for (const api of open.splice(0)) api.dispose();
  screen.phone(false);
});

test("a window resized past the phone width gets the phone layout, and its own one back", async () => {
  openBuiltIn("advanced");
  setSetting("editor.splitViews", true);
  store.openWorkspace("window-size", () => TEMPLATES.find((t) => t.make().type === "game")!.make());
  attachDock(make());
  attachBar("bottom", make());
  attachBar("right", make());
  dockApis().main!.getPanel("preview")!.api.setActive();
  await settle();
  const wide = groups();
  const key = layoutKey("dock");
  const saved = localStorage.getItem(key);
  expect(wide).toHaveLength(1);

  screen.phone(true);
  // A change while the window is still moving isn't the phone's layout.
  dockApis().main!.layout(700, 600);
  await settle();
  expect(groups()).toHaveLength(2);
  expect(layoutKey("dock")).not.toBe(key);
  expect(JSON.parse(localStorage.getItem(key)!).panels).toEqual(JSON.parse(saved!).panels);

  screen.phone(false);
  await settle();
  expect(groups()).toEqual(wide);
});

test("a side bar that comes back to the shell is open or closed as it was left", async () => {
  const bar = createBar<string>("test", { view: "a", open: true, width: 240 });
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const regions = { title: 0, status: 0, activity: 0, sidebar: 0, editor: 0, bottom: 0, right: 0 };
  const show = (wide: boolean) =>
    act(async () =>
      root.render(
        createElement(Shell, {
          regions,
          hidden: {},
          bars: wide ? { sidebar: { ...bar, start: bar.get() } } : {},
          children: null,
        }),
      ),
    );
  const shown = () => {
    const region = document.querySelector("[data-region=sidebar]")!;
    return !region.hasAttribute("inert");
  };
  await show(true);
  expect(shown()).toBe(true);
  await show(false);
  expect(shown()).toBe(false);
  expect(bar.get().open).toBe(true);
  await show(true);
  expect(shown()).toBe(true);
  act(() => bar.toggle());
  expect(shown()).toBe(false);
  await act(async () => root.unmount());
});

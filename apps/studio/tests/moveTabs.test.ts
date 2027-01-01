// @vitest-environment jsdom
import { createDockview, type DockviewApi } from "dockview-react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

vi.hoisted(() => {
  Object.assign(globalThis, {
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
});

import {
  canMoveTab,
  canMoveTabToGroup,
  moveTab,
  moveTabToGroup,
} from "../src/editor/shell/dock/moveTabs.ts";
import { bars, state } from "../src/editor/shell/dock/state.ts";

const make = () => {
  const api = createDockview(document.body.appendChild(document.createElement("div")), {
    createComponent: () => ({ element: document.createElement("div"), init() {} }),
  });
  api.layout(1000, 600);
  return api;
};
const ids = (api: DockviewApi) => api.groups.map((g) => g.panels.map((p) => p.id).join(""));

let dock: DockviewApi;
let bar: DockviewApi;
beforeEach(() => {
  [dock, bar] = [make(), make()];
  state.dock = dock;
  bars.right = bar;
  for (const id of ["a", "b", "c"]) dock.addPanel({ id, component: "x" });
  bar.addPanel({ id: "z", component: "x" });
  // jsdom has no layout, so each group is given a place, the bar's after the dock's.
  const place = (api: DockviewApi, left: number) => {
    for (const g of api.groups)
      g.element.getBoundingClientRect = () => new DOMRect(left, 0, 100, 100);
  };
  place(dock, 0);
  place(bar, 500);
  dock.getPanel("a")!.api.setActive();
});
afterEach(() => {
  state.dock = null;
  delete bars.right;
  dock.dispose();
  bar.dispose();
});

test("a tab moves past the ones beside it, and stops at the end", () => {
  expect([canMoveTab(-1), canMoveTab(1)]).toEqual([false, true]);
  moveTab(1);
  expect(ids(dock)).toEqual(["bac"]);
  moveTab(1);
  moveTab(1);
  expect(ids(dock)).toEqual(["bca"]);
  expect(dock.activePanel?.id).toBe("a");
});

test("a tab moves to another area's tabs", () => {
  expect(canMoveTabToGroup()).toBe(true);
  moveTabToGroup(1);
  expect([ids(dock), ids(bar)]).toEqual([["bc"], ["za"]]);
});

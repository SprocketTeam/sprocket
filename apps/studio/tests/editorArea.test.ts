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

import { transfer } from "../src/editor/shell/dock/moves.ts";
import { keepEditorArea, plainFloatDrops } from "../src/editor/shell/dock/patches.ts";
import { dockGroup } from "../src/editor/shell/windows.ts";

const make = () => {
  const api = createDockview(document.body.appendChild(document.createElement("div")), {
    createComponent: () => ({ element: document.createElement("div"), init() {} }),
  });
  api.layout(1000, 600);
  return api;
};
const places = (api: DockviewApi) =>
  api.groups.map((g) => `${g.api.location.type}:${g.panels.map((p) => p.id).join()}`).sort();

let dock: DockviewApi;
beforeEach(() => {
  dock = make();
  keepEditorArea(dock);
  plainFloatDrops(dock);
  dock.addPanel({ id: "script:a", component: "x" });
  dock.addPanel({
    id: "scene",
    component: "x",
    position: { referencePanel: "script:a", direction: "right" },
  });
  dock.getPanel("scene")!.group.api.setSize({ width: 300 });
});
afterEach(() => dock.dispose());

test("the editor area keeps its place when its last file floats, and fills when it's docked", () => {
  const file = dock.getPanel("script:a")!;
  dock.addFloatingGroup(file);
  expect(places(dock)).toEqual(["floating:script:a", "grid:", "grid:scene"]);
  expect(dock.getPanel("scene")!.group.api.width).toBe(300);
  dockGroup(dock, file.group);
  expect(places(dock)).toEqual(["grid:scene", "grid:script:a"]);
});

test("the last file dragged onto a floating window or a bar leaves the area too", () => {
  for (const position of ["center", "left"] as const) {
    const b = dock.addPanel({ id: "script:b", component: "x" });
    dock.addFloatingGroup(b);
    dock.getPanel("script:a")!.api.moveTo({ group: b.group, position });
    expect(places(dock).filter((p) => p.startsWith("grid"))).toEqual(["grid:", "grid:scene"]);
    dock.removePanel(b);
    dock.getPanel("script:a")!.api.moveTo({
      group: dock.groups.find((g) => !g.panels.length)!,
      position: "center",
    });
    expect(places(dock)).toEqual(["grid:scene", "grid:script:a"]);
  }
  const bar = make();
  transfer(dock, dock.getPanel("script:a")!, bar);
  expect(places(dock)).toEqual(["grid:", "grid:scene"]);
  bar.dispose();
});

test("Scene, or a file with others beside it, leaves nothing behind", () => {
  const b = dock.addPanel({
    id: "script:b",
    component: "x",
    position: { referencePanel: "script:a", direction: "below" },
  });
  dock.addFloatingGroup(b);
  dock.addFloatingGroup(dock.getPanel("scene")!);
  expect(places(dock)).toEqual(["floating:scene", "floating:script:b", "grid:script:a"]);
});

test("a drop beside a tab shows on the tab itself in a floating window, as in a docked group", () => {
  dock.addFloatingGroup(dock.getPanel("scene")!);
  const tab = dock.getPanel("scene")!.group.element.querySelector<HTMLElement>(".dv-tab")!;
  const dragged = dock.getPanel("script:a")!.group.element.querySelector(".dv-tab")!;
  const drag = (type: string) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 5, clientY: 5 });
    return Object.assign(event, { dataTransfer: { setData() {}, setDragImage() {}, items: [] } });
  };
  Object.defineProperties(tab, { offsetWidth: { value: 100 }, offsetHeight: { value: 30 } });
  tab.getBoundingClientRect = () => new DOMRect(0, 0, 100, 30);
  dragged.dispatchEvent(drag("dragstart"));
  tab.dispatchEvent(drag("dragenter"));
  tab.dispatchEvent(drag("dragover"));
  expect(tab.querySelector(".dv-drop-target-selection.dv-drop-target-left")).not.toBeNull();
  expect(document.querySelector(".dv-drop-target-anchor")).toBeNull();
});

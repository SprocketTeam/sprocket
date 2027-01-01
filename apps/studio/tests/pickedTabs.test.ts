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

import { hasCloseButton } from "../src/editor/shell/dock/lookup.ts";
import { gather, pickedTabs, pickTab, tabsWith } from "../src/editor/shell/dock/pickedTabs.ts";

let api: DockviewApi;
const click = (id: string, held: Partial<MouseEvent> = {}) =>
  pickTab(api.getPanel(id)!, { shiftKey: false, metaKey: false, ctrlKey: false, ...held });
const names = (id: string) => api.getPanel(id)!.group.panels.map((p) => p.id);

beforeEach(() => {
  api = createDockview(document.body.appendChild(document.createElement("div")), {
    createComponent: () => ({ element: document.createElement("div"), init() {} }),
  });
  api.layout(1000, 600);
  for (const id of ["a", "b", "c", "d", "e"]) api.addPanel({ id, component: "x" });
  api.addPanel({ id: "far", component: "x", position: { direction: "right" } });
  click("a");
});
afterEach(() => api.dispose());

test("Shift picks a range, Command one more, and a plain click none", () => {
  click("c", { shiftKey: true });
  expect(pickedTabs.get()).toEqual(["a", "b", "c"]);
  click("e", { metaKey: true });
  click("b", { metaKey: true });
  expect(pickedTabs.get()).toEqual(["a", "c", "e"]);
  expect(tabsWith(api.getPanel("c")!).map((p) => p.id)).toEqual(["a", "c", "e"]);
  expect(tabsWith(api.getPanel("b")!).map((p) => p.id)).toEqual(["b"]);
  click("d");
  expect(pickedTabs.get()).toEqual([]);
});

test("picked tabs follow the dragged one, in their order", () => {
  const bring = (id: string, picks: string[]) =>
    gather(
      api.getPanel(id)!,
      picks.map((p) => api.getPanel(p)!),
    );
  const far = api.getPanel("far")!.group;
  api.getPanel("b")!.api.moveTo({ group: far, position: "center", index: 0 });
  bring("b", ["a", "b", "d"]);
  expect(names("b")).toEqual(["a", "b", "d", "far"]);
  expect(names("c")).toEqual(["c", "e"]);
  api.getPanel("a")!.api.moveTo({ group: far, position: "center", index: 3 });
  bring("a", ["a", "b"]);
  expect(names("b")).toEqual(["d", "far", "a", "b"]);
});

test("files and pages have a close button, and panels don't", () => {
  for (const id of ["script:1", "settings", "extension:x", "sprite-editor", "peek"])
    expect(hasCloseButton(id), id).toBe(true);
  for (const id of ["scene", "preview", "inspector", "output", "assets", "side:x:y"])
    expect(hasCloseButton(id), id).toBe(false);
});

test("closing the focused tab is about the area in use, and leaves panels open", async () => {
  const { state, bars } = await import("../src/editor/shell/dock/state.ts");
  const { closeActiveTab, closeFocusedPanel } = await import("../src/editor/shell/dock/tabs.ts");
  const bottom = createDockview(document.body.appendChild(document.createElement("div")), {
    createComponent: () => ({ element: document.createElement("div"), init() {} }),
  });
  bottom.layout(500, 300);
  api.addPanel({ id: "script:1", component: "x" });
  bottom.addPanel({ id: "output", component: "x" });
  bottom.addPanel({ id: "references", component: "x" });
  const was = [state.dock, bars.bottom] as const;
  state.dock = api;
  bars.bottom = bottom;
  const areas = [api, bottom].map(
    (dock) => [dock, dock.groups[0]!.element.closest(".dv-dockview")!] as const,
  );
  const use = (used: DockviewApi) => {
    for (const [dock, area] of areas) area.toggleAttribute("data-active", dock === used);
  };
  use(bottom);
  expect(closeActiveTab()).toBe(true);
  expect(bottom.getPanel("references")).toBeUndefined();
  expect(api.getPanel("script:1")).toBeDefined();
  expect(closeActiveTab()).toBe("stays");
  expect(bottom.getPanel("output")).toBeDefined();
  closeFocusedPanel();
  expect(bottom.getPanel("output")).toBeUndefined();
  use(api);
  expect(closeActiveTab()).toBe(true);
  expect(api.getPanel("script:1")).toBeUndefined();
  [state.dock, bars.bottom] = was;
  bottom.dispose();
});

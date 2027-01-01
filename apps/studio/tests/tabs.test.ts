// @vitest-environment jsdom
import { act, createElement as h } from "react";
import { createPortal } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";

let root: Root;
let panel: HTMLElement;
const observers = new Set<() => void>();

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      #run: () => void;
      constructor(run: () => void) {
        this.#run = run;
      }
      observe() {
        observers.add(this.#run);
      }
      unobserve() {}
      disconnect() {
        observers.delete(this.#run);
      }
    },
  );
  // jsdom has no layout: like a browser's, an element outside the page has no size.
  for (const side of ["offsetWidth", "offsetHeight"] as const)
    vi.spyOn(HTMLElement.prototype, side, "get").mockImplementation(function (this: HTMLElement) {
      return this.isConnected ? 50 : 0;
    });
  root = createRoot(document.createElement("div"));
  panel = document.createElement("div");
});

afterEach(() => {
  act(() => root.unmount());
  panel.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const draw = (value: string, tabs = ["a", "b"], variant: "line" | "segmented" = "line") =>
  act(() =>
    root.render(
      createPortal(
        h(
          Tabs,
          { value },
          h(TabsList, { variant }, ...tabs.map((t) => h(TabsTrigger, { key: t, value: t }, t))),
          ...tabs.map((t) => h(TabsContent, { key: t, value: t }, t)),
        ),
        panel,
      ),
    ),
  );
const resize = () => act(() => [...observers].forEach((run) => run()));
// What dockview does with a panel behind another tab.
const bringToFront = () => {
  document.body.append(panel);
  resize();
};
const sendToBack = () => {
  panel.remove();
  resize();
};
const line = () => panel.querySelector<HTMLElement>("[data-slot=tabs-indicator]")!;
const labelledBy = () => panel.querySelector("[role=tabpanel]")!.getAttribute("aria-labelledby");
const activeTab = () => panel.querySelector("[role=tab][aria-selected=true]")!;

test("tabs first drawn outside the page get their line when they're shown", () => {
  draw("a");
  const before = activeTab();
  bringToFront();
  expect(line().hidden).toBe(false);
  expect(line().style.getPropertyValue("--active-tab-width")).toBe("50px");
  expect(labelledBy()).toBe(activeTab().id);
  expect(activeTab()).toBe(before);
});

test("a tab added while the list is outside the page keeps the line", () => {
  document.body.append(panel);
  draw("a");
  sendToBack();
  draw("a", ["a", "b", "c"]);
  bringToFront();
  expect(line().hidden).toBe(false);
  expect(labelledBy()).toBe(activeTab().id);
});

test("tabs without a line also work after being drawn outside the page", () => {
  draw("a", ["a", "b"], "segmented");
  bringToFront();
  expect(labelledBy()).toBe(activeTab().id);
  expect([...panel.querySelectorAll<HTMLElement>("[role=tab]")].map((t) => t.tabIndex)).toEqual([
    0, -1,
  ]);
});

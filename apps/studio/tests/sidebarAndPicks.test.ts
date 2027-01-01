// @vitest-environment jsdom
import { act, createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";
import { PickAll, PickBox, PickList } from "@sprocket/ui/chrome/pick-list";
import {
  Sidebar,
  SidebarLabel,
  SidebarMenuButton,
  SidebarProvider,
  SidebarTrigger,
} from "@sprocket/ui/chrome/sidebar";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

let width = 1200;
vi.hoisted(() => {
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
});

let root: ReturnType<typeof createRoot>;
const show = async (element: React.ReactElement) => {
  vi.stubGlobal("innerWidth", width);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(element));
};
beforeEach(() => void (width = 1200));
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const tooltip = () => document.querySelector("[data-slot=tooltip-content][data-open]")?.textContent;
const focusRow = async () => {
  const row = document.querySelector<HTMLElement>("[data-sidebar=menu-button]")!;
  await act(async () => row.blur());
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    row.focus();
    await new Promise((done) => setTimeout(done, 30));
  });
};

test("a sidebar's tooltips show only while it's collapsed", async () => {
  const row = h(SidebarMenuButton, { tooltip: "Academy" }, h(SidebarLabel, null, "Academy"));
  await show(h(SidebarProvider, null, h(Sidebar, { collapsible: "icon" }, row), h(SidebarTrigger)));
  await focusRow();
  expect(tooltip()).toBeUndefined();
  const toggle = () =>
    act(async () => document.querySelector<HTMLElement>("[data-sidebar=trigger]")!.click());
  await toggle();
  await focusRow();
  expect(tooltip()).toBe("Academy");
  await toggle();
  await focusRow();
  expect(tooltip()).toBeUndefined();
});

test("picking with Shift takes the range, and the first box takes all or none", async () => {
  const order = ["a", "b", "c", "d"];
  let picked: string[] = [];
  function List() {
    const [value, setValue] = useState<string[]>([]);
    picked = value;
    return h(
      PickList,
      { order, value, onValueChange: setValue },
      h(PickAll, { "aria-label": "all" }),
      order.map((key) => h(PickBox, { key, value: key, "aria-label": key })),
    );
  }
  await show(h(List));
  const box = (name: string) => document.querySelector<HTMLElement>(`[aria-label=${name}]`)!;
  const click = (name: string, shiftKey = false) =>
    act(async () => {
      box(name).dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey }),
      );
    });
  await click("b");
  expect(box("all").getAttribute("aria-checked")).toBe("mixed");
  await click("d", true);
  expect(picked).toEqual(["b", "c", "d"]);
  await click("c");
  expect(picked).toEqual(["b", "d"]);
  await click("all");
  expect(picked.toSorted()).toEqual(order);
  expect(box("all").getAttribute("aria-checked")).toBe("true");
  await click("all");
  expect(picked).toEqual([]);
  expect(box("a").getAttribute("aria-checked")).toBe("false");
});

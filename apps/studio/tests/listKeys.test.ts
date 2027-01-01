// @vitest-environment jsdom
import { act, createElement as h, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { listMove, listTarget, type ListRow } from "@sprocket/ui/lib/list-keys";
import {
  Combobox,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@sprocket/ui/chrome/combobox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { Menubar, MenubarMenu, MenubarTrigger } from "@sprocket/ui/chrome/menubar";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@sprocket/ui/chrome/select";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";

// i item, x disabled, - separator
const rows = (s: string) =>
  s.split("").map((c): ListRow => (c === "-" ? "separator" : c === "x" ? "disabled" : "item"));
const next = (menu: ListRow[], at: number) => listTarget(menu, at, "nextGroup");
const previous = (menu: ListRow[], at: number) => listTarget(menu, at, "previousGroup");

test("down goes to the next group's first enabled item, and wraps", () => {
  const menu = rows("ii-xi-ii");
  expect(next(menu, -1)).toBe(0);
  expect(next(menu, 1)).toBe(4);
  expect(next(menu, 3)).toBe(6);
  expect(next(menu, 7)).toBe(0);
});

test("up goes to the previous group, and to the first item from inside the first one", () => {
  const menu = rows("ii-xi-ii");
  expect(previous(menu, -1)).toBe(6);
  expect(previous(menu, 7)).toBe(4);
  expect(previous(menu, 4)).toBe(0);
  expect(previous(menu, 1)).toBe(0);
  expect(previous(menu, 0)).toBe(6);
});

test("groups with nothing enabled are passed over", () => {
  expect(next(rows("i-xx-i"), 0)).toBe(5);
  expect(previous(rows("i-xx-i"), 5)).toBe(0);
  expect(previous(rows("x-ii"), 3)).toBe(2);
  expect(next(rows("ii"), 1)).toBe(0);
});

test("between groups with nothing enabled, it goes to the first one beside", () => {
  const menu = rows("i-xx-xx-i");
  expect(next(menu, 3)).toBe(5);
  expect(previous(menu, 6)).toBe(2);
  // One with something enabled beside it is still where it goes.
  expect(next(menu, 5)).toBe(8);
  expect(previous(menu, 2)).toBe(0);
  expect(next(rows("xx-x"), 0)).toBe(3);
});

test("first and last skip disabled items", () => {
  expect(listTarget(rows("xi-ix"), 3, "first")).toBe(1);
  expect(listTarget(rows("xi-ix"), 1, "last")).toBe(3);
  expect(listTarget(rows("xx"), -1, "last")).toBe(-1);
});

describe("listMove", () => {
  const keys = (combo: string) => {
    const parts = combo.split("+");
    return {
      key: parts.at(-1)!,
      altKey: parts.includes("Alt"),
      ctrlKey: parts.includes("Control"),
      metaKey: parts.includes("Meta"),
      shiftKey: parts.includes("Shift"),
    };
  };
  test("Command on a Mac and Control elsewhere go by group", () => {
    expect(listMove(keys("Meta+ArrowDown"), "vertical", true)).toBe("nextGroup");
    expect(listMove(keys("Control+ArrowUp"), "vertical", false)).toBe("previousGroup");
    expect(listMove(keys("Control+ArrowDown"), "vertical", true)).toBeNull();
    expect(listMove(keys("Meta+ArrowDown"), "vertical", false)).toBeNull();
  });
  test("Option goes to an end", () => {
    expect(listMove(keys("Alt+ArrowUp"), "vertical", true)).toBe("first");
    expect(listMove(keys("Alt+ArrowDown"), "vertical", false)).toBe("last");
    expect(listMove(keys("Alt+ArrowRight"), "horizontal", true)).toBe("last");
  });
  test("plain arrows, Shift, both keys, and the other axis are left alone", () => {
    for (const combo of [
      "ArrowDown",
      "Shift+Alt+ArrowDown",
      "Meta+Alt+ArrowDown",
      "Alt+ArrowLeft",
      "Meta+ArrowLeft",
    ])
      expect(listMove(keys(combo), "vertical", true)).toBeNull();
    // Back in the browser, which navKeys handles.
    expect(listMove(keys("Meta+ArrowLeft"), "horizontal", true)).toBeNull();
  });
});

describe("in the components", () => {
  let root: Root;
  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    Element.prototype.getAnimations = () => [];
    root = createRoot(document.body.appendChild(document.createElement("div")));
  });
  afterEach(() => act(() => root.unmount()));

  const render = (node: ReactNode) => act(async () => root.render(node));
  const press = async (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    await act(async () => {
      document.activeElement!.dispatchEvent(event);
    });
    return event;
  };
  const highlighted = () => document.querySelector("[data-highlighted]")?.textContent;
  // jsdom isn't a Mac.
  const GROUP = { ctrlKey: true };
  const END = { altKey: true };

  test("a menu", async () => {
    await render(
      h(
        DropdownMenu,
        { open: true },
        h(DropdownMenuTrigger, null, "Open"),
        h(
          DropdownMenuContent,
          null,
          h(DropdownMenuItem, null, "A"),
          h(DropdownMenuItem, null, "B"),
          h(DropdownMenuSeparator),
          h(DropdownMenuItem, null, "C"),
          h(DropdownMenuItem, { disabled: true }, "D"),
        ),
      ),
    );
    await act(async () => document.querySelector<HTMLElement>('[role="menuitem"]')!.focus());
    await press("ArrowDown", GROUP);
    expect(highlighted()).toBe("C");
    await press("ArrowUp", END);
    expect(highlighted()).toBe("A");
    await press("ArrowDown", END);
    expect(highlighted()).toBe("C");
    // A plain arrow stops on a disabled item.
    await press("ArrowDown");
    expect(highlighted()).toBe("D");
    await press("ArrowUp", END);
    expect(highlighted()).toBe("A");
  });

  test("a select", async () => {
    await render(
      h(
        Select,
        { open: true, value: "a" },
        h(SelectTrigger, null, "Open"),
        h(
          SelectContent,
          null,
          ...["a", "b", "c"].map((v) => h(SelectItem, { key: v, value: v, children: v })),
        ),
      ),
    );
    await act(async () => document.querySelector<HTMLElement>('[role="option"]')!.focus());
    await press("ArrowDown", END);
    expect(document.activeElement?.textContent).toBe("c");
    expect(highlighted()).toBe("c");
  });

  test("the menu bar", async () => {
    await render(
      h(
        Menubar,
        null,
        ...["File", "Edit", "View"].map((name) =>
          h(MenubarMenu, { key: name }, h(MenubarTrigger, null, name)),
        ),
      ),
    );
    const first = document.querySelector<HTMLElement>("[data-slot=menu-trigger]")!;
    await act(async () => first.focus());
    await press("ArrowRight", END);
    expect(document.activeElement?.textContent).toBe("View");
    await press("ArrowLeft", END);
    expect(document.activeElement?.textContent).toBe("File");
  });

  test("a combobox, from its search box", async () => {
    const item = (v: string, disabled = false) =>
      h(ComboboxItem, { key: v, value: v, disabled, children: v });
    await render(
      h(
        Combobox,
        { open: true, items: ["a", "b", "c", "d"], filter: false } as never,
        h(ComboboxInput, { showTrigger: false }),
        h(
          ComboboxList,
          null,
          h(ComboboxGroup, null, item("a"), item("b")),
          h(ComboboxGroup, null, item("c"), item("d", true)),
        ),
      ),
    );
    const input = document.querySelector("input")!;
    await act(async () => input.focus());
    await press("ArrowDown", END);
    expect(highlighted()).toBe("c");
    await press("ArrowUp", END);
    expect(highlighted()).toBe("a");
    await press("ArrowDown", GROUP);
    expect(highlighted()).toBe("c");
    await press("ArrowUp");
    expect(highlighted()).toBe("b");
    expect(document.activeElement).toBe(input);
    expect((await press("ArrowLeft", GROUP)).defaultPrevented).toBe(false);
    expect((await press("ArrowRight", END)).defaultPrevented).toBe(false);
  });
});

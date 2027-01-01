// @vitest-environment jsdom
import { act, createElement as h, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
} from "@sprocket/ui/chrome/alert-dialog";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { Dialog, DialogContent, DialogTitle } from "@sprocket/ui/chrome/dialog";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { guardPopups } from "../src/editor/shell/popupGuard.ts";

let root: Root;
let openTop: () => void;

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.getAnimations = () => [];
  Element.prototype.checkVisibility = () => true;
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
});

const wait = () => act(async () => void (await new Promise((done) => setTimeout(done, 40))));
const shown = () =>
  [...document.querySelectorAll("[data-slot$=dialog-content][data-open]")].map((el) => el.id);
const escape = async (on: Element) => {
  await act(async () => {
    on.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
  });
  await wait();
};
const press = async (on: Element) => {
  await act(async () => {
    on.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" }));
    on.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    on.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "mouse" }));
    on.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    on.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
  });
  await wait();
};
const backdrops = () => [...document.querySelectorAll("[data-slot$=dialog-backdrop]")];

/** Two dialogs beside each other in the tree, as the studio has them. */
function Siblings({ alert = false }) {
  const [below, setBelow] = useState(true);
  const [top, setTop] = useState(false);
  openTop = () => setTop(true);
  return [
    h(
      Dialog,
      { key: "below", open: below, onOpenChange: setBelow },
      h(
        DialogContent,
        { id: "below" },
        h(DialogTitle, null, "Below"),
        h("input", { id: "search" }),
        h("button", { id: "opener" }, "Rename"),
      ),
    ),
    alert
      ? h(
          AlertDialog,
          { key: "alert", open: top, onOpenChange: setTop },
          h(
            AlertDialogContent,
            { id: "top" },
            h(AlertDialogTitle, null, "Top"),
            h("input", { id: "name", autoFocus: true }),
          ),
        )
      : h(
          Dialog,
          { key: "top", open: top, onOpenChange: setTop },
          h(
            DialogContent,
            { id: "top" },
            h(DialogTitle, null, "Top"),
            h("input", { id: "name", autoFocus: true }),
          ),
        ),
  ];
}

async function both(alert = false) {
  await act(async () => root.render(h(Siblings, { alert })));
  await wait();
  await act(async () => document.getElementById("opener")!.focus());
  await act(async () => openTop());
  await wait();
  expect(shown()).toEqual(["below", "top"]);
}

test.each([
  ["the top dialog", () => document.getElementById("name")!],
  ["the page", () => document.body],
  ["the dialog below", () => document.getElementById("search")!],
])("Escape on %s closes only the top one, then the one below", async (_, target) => {
  await both();
  await escape(target());
  expect(shown()).toEqual(["below"]);
  await escape(document.body);
  expect(shown()).toEqual([]);
});

test("Escape closes only an alert dialog on top", async () => {
  await both(true);
  await escape(document.body);
  expect(shown()).toEqual(["below"]);
});

test("a dialog inside another is on top of it, even when both open at once", async () => {
  const closed: string[] = [];
  const dialog = (id: string, inside?: ReactNode) =>
    h(
      Dialog,
      { open: true, onOpenChange: () => void closed.push(id) },
      h(DialogContent, { id }, h(DialogTitle, null, id), inside),
    );
  await act(async () => root.render(dialog("outer", dialog("inner"))));
  await wait();
  await escape(document.body);
  expect(closed).toEqual(["inner"]);
});

test("a press outside closes only the top one", async () => {
  await both();
  await press(backdrops().at(-1)!);
  expect(shown()).toEqual(["below"]);
  await press(backdrops()[0]!);
  expect(shown()).toEqual([]);
});

test("focus stays in the top dialog, and goes back into the one below", async () => {
  await both();
  const name = document.getElementById("name")!;
  expect(document.activeElement).toBe(name);
  // A browser doesn't focus anything inert, but jsdom does.
  expect(document.getElementById("below")!.inert).toBe(true);
  await escape(name);
  expect(document.activeElement).toBe(document.getElementById("opener"));
});

test("focus goes into the dialog below when what opened the top one is gone", async () => {
  await both();
  document.getElementById("opener")!.remove();
  await escape(document.getElementById("name")!);
  expect(document.getElementById("below")!.contains(document.activeElement)).toBe(true);
});

/** A real press on `on`, as the guard hears it: jsdom can't make trusted events. */
async function realPress(hear: Map<string, (e: Event) => void>, on: Element) {
  await act(async () => {
    for (const [type, listener] of hear) {
      const event = (type.startsWith("pointer") ? PointerEvent : MouseEvent).prototype;
      const own = {
        type,
        target: on,
        isTrusted: true,
        button: 0,
        altKey: false,
        ctrlKey: false,
        detail: 1,
      };
      const calls = { stopImmediatePropagation: vi.fn(), preventDefault: vi.fn() };
      listener(
        Object.create(
          event,
          Object.fromEntries(
            Object.entries({ ...own, ...calls }).map(([key, value]) => [key, { value }]),
          ),
        ),
      );
    }
  });
  await wait();
}

test("the popup guard closes a context menu and keeps the dialog around it", async () => {
  const hear = new Map<string, (e: Event) => void>();
  const listen = vi
    .spyOn(window, "addEventListener")
    .mockImplementation((type: string, listener: unknown) => {
      hear.set(type, listener as (e: Event) => void);
    });
  guardPopups();
  listen.mockRestore();
  const onOpenChange = vi.fn();
  await act(async () =>
    root.render(
      h(
        Dialog,
        { open: true, onOpenChange },
        h(
          DialogContent,
          { id: "below" },
          h(DialogTitle, null, "Open Project"),
          h(
            ContextMenu,
            null,
            h(ContextMenuTrigger, { id: "project" }, "Project"),
            h(ContextMenuContent, null, h(ContextMenuItem, null, "Rename…")),
          ),
        ),
      ),
    ),
  );
  await wait();
  const menu = () => document.querySelector("[data-slot=menu-content][data-open]");
  await act(async () => {
    document
      .getElementById("project")!
      .dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }));
  });
  await wait();
  expect(menu()).not.toBeNull();
  await realPress(hear, backdrops()[0]!);
  expect(menu()).toBeNull();
  expect(onOpenChange).not.toHaveBeenCalled();
});

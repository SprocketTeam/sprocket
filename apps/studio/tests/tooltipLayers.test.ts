// @vitest-environment jsdom
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@sprocket/ui/chrome/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { Popover, PopoverContent } from "@sprocket/ui/chrome/popover";
import { expect, test, vi } from "vite-plus/test";

const wait = (ms = 40) => act(async () => void (await new Promise((done) => setTimeout(done, ms))));

test("a menu opened from a button with its tooltip showing keeps the popover around it open", async () => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.getAnimations = () => [];
  Element.prototype.checkVisibility = () => true;
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const onOpenChange = vi.fn();
  await act(async () =>
    root.render(
      h(
        Popover,
        { open: true, onOpenChange },
        h(
          PopoverContent,
          null,
          h(
            DropdownMenu,
            null,
            h(DropdownMenuTrigger, {
              render: h(Button, { id: "move", tooltip: "Move to Folder" }, "Move"),
            }),
            h(DropdownMenuContent, null, h(DropdownMenuItem, null, "New Folder")),
          ),
        ),
      ),
    ),
  );
  await wait();
  const button = document.getElementById("move")!;
  const point = (type: string) =>
    act(async () => {
      button.dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerType: "mouse", button: 0 }),
      );
    });
  await point("pointerover");
  await point("pointerenter");
  await wait(100);
  expect(document.querySelector("[data-slot=tooltip-content][data-open]")).not.toBeNull();
  await point("pointerdown");
  await act(async () => {
    button.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
  });
  await wait(300);
  const item = document.querySelector<HTMLElement>("[role=menuitem]")!;
  await act(async () => item.focus());
  await wait();
  expect(onOpenChange).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});

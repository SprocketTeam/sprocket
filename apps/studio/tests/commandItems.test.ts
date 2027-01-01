// @vitest-environment jsdom
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { Command, CommandInput, CommandItem, CommandList } from "@sprocket/ui/chrome/command";
import { expect, test, vi } from "vite-plus/test";

test("arrow keys reach an item that can't run", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  await act(async () =>
    root.render(
      h(
        Command,
        { filter: false } as never,
        h(CommandInput, { autoFocus: true }),
        h(
          CommandList,
          null,
          h(CommandItem, { value: "a", label: "A" }, "A"),
          h(CommandItem, { value: "b", label: "B", disabledWhy: "Not now" }, "B"),
          h(CommandItem, { value: "c", label: "C" }, "C"),
        ),
      ),
    ),
  );
  const lit = () => box.querySelector("[data-highlighted]")?.textContent;
  await vi.waitFor(() => expect(lit()).toBe("A"));
  const down = () =>
    act(async () => {
      box
        .querySelector("input")!
        .dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
  await down();
  expect(lit()).toBe("B");
  expect(box.querySelector("[data-hint='Not now']")!.getAttribute("aria-disabled")).toBe("true");
  await down();
  expect(lit()).toBe("C");
  await act(async () => root.unmount());
});

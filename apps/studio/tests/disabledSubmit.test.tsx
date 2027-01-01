// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vite-plus/test";
import { Button } from "@sprocket/ui/chrome/button";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// It stays focusable so that its reason can show, and the browser presses it for Enter in a field.
test("a submit button with a reason doesn't submit its form", async () => {
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const sent = vi.fn((event: React.FormEvent) => event.preventDefault());
  const show = (why?: string) =>
    act(async () =>
      root.render(
        <form onSubmit={sent}>
          <Button type="submit" disabledWhy={why}>
            Save
          </Button>
        </form>,
      ),
    );
  await show("Nothing changed");
  const button = box.querySelector("button")!;
  expect(button.dataset.hint).toBe("Nothing changed");
  await act(async () => button.click());
  expect(sent).not.toHaveBeenCalled();
  await show();
  await act(async () => button.click());
  expect(sent).toHaveBeenCalledOnce();
  await act(async () => root.unmount());
});

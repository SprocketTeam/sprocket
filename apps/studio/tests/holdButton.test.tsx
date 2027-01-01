// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vite-plus/test";
import { HoldButton } from "@sprocket/ui/chrome/hold-button";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

test("acts once held, and not on a short press", async () => {
  vi.useFakeTimers();
  const held = vi.fn();
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  await act(async () => root.render(<HoldButton onHold={held}>Hold to Delete</HoldButton>));
  const button = box.querySelector("button")!;
  const key = (type: string) =>
    button.dispatchEvent(
      new KeyboardEvent(type, { key: "Enter", bubbles: true, cancelable: true }),
    );
  await act(async () => button.focus());

  await act(async () => key("keydown"));
  await act(async () => vi.advanceTimersByTime(300));
  await act(async () => key("keyup"));
  expect(held).not.toHaveBeenCalled();

  await act(async () => key("keydown"));
  await act(async () => vi.advanceTimersByTime(1100));
  await act(async () => key("keyup"));
  expect(held).toHaveBeenCalledTimes(1);

  // A screen reader's click has no press.
  await act(async () => button.click());
  expect(held).toHaveBeenCalledTimes(2);
  await act(async () => root.unmount());
  vi.useRealTimers();
});

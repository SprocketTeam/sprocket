import { onPressClick } from "@sprocket/ui/lib/press";
import { describe, expect, test, vi } from "vite-plus/test";

describe("a press's own click", () => {
  test("is handled once", () => {
    const target = new EventTarget();
    const listener = vi.fn();
    onPressClick(target, listener);
    target.dispatchEvent(new Event("click"));
    target.dispatchEvent(new Event("click"));
    expect(listener).toHaveBeenCalledOnce();
  });

  test("a press with no click leaves the next click alone", () => {
    const target = new EventTarget();
    const listener = vi.fn();
    onPressClick(target, listener);
    target.dispatchEvent(new Event("pointerdown"));
    target.dispatchEvent(new Event("click"));
    expect(listener).not.toHaveBeenCalled();
  });
});

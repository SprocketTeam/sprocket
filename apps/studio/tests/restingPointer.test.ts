// @vitest-environment jsdom
import { ignoreRestingLeave } from "@sprocket/ui/hooks/use-resting-pointer";
import { expect, test, vi } from "vite-plus/test";

test("a menu only hears the pointer leave when the pointer moved", () => {
  const menu = document.createElement("div");
  const left = vi.fn();
  ignoreRestingLeave(menu);
  menu.addEventListener("pointerleave", left);
  const send = (type: string, x: number) =>
    menu.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: 5 }));
  send("pointermove", 10);
  send("pointerleave", 10);
  expect(left).not.toHaveBeenCalled();
  send("pointerleave", 80);
  expect(left).toHaveBeenCalledOnce();
});

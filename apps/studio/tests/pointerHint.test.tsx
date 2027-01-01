// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vite-plus/test";
import { PointerHint } from "@sprocket/ui/chrome/hint";
import { Toggle } from "@sprocket/ui/chrome/toggle";
import { ToolbarButton } from "@sprocket/ui/chrome/toolbar";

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
vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => undefined }));

const show = async (what: React.ReactNode) => {
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  await act(async () => root.render(what));
  return { box, close: () => act(async () => root.unmount()) };
};
const rest = async (el: Element) => {
  const at = { bubbles: true, clientX: 40, clientY: 30, pointerType: "mouse" };
  await act(async () => {
    el.dispatchEvent(new PointerEvent("pointerover", at));
    el.dispatchEvent(new PointerEvent("pointerenter", { ...at, bubbles: false }));
    el.dispatchEvent(new PointerEvent("pointermove", at));
  });
  await act(() => new Promise((done) => setTimeout(done, 700)));
};
const tip = () => document.querySelector("[role=tooltip]:popover-open, [role=tooltip][data-open]");

test("shows for a row, and for a name only while it's cut off", async () => {
  const row = await show(
    <PointerHint label="Details">
      <button type="button">Row</button>
    </PointerHint>,
  );
  await rest(row.box.querySelector("button")!);
  expect(tip()?.textContent).toBe("Details");
  await row.close();

  const name = await show(
    <PointerHint whenCut label="A long name">
      <span>A long name</span>
    </PointerHint>,
  );
  const text = name.box.querySelector("span")!;
  await rest(text);
  expect(tip()).toBeNull();
  await act(async () => {
    text.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, pointerType: "mouse" }));
    text.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }));
  });
  Object.defineProperty(text, "scrollWidth", { value: 90 });
  await rest(text);
  expect(tip()?.textContent).toBe("A long name");
  await name.close();
});

test("the view toolbar is one tab stop, and the arrows move in it", async () => {
  const { ViewToolbar } = await import("../src/editor/scene/ViewToolbar.tsx");
  const { box, close } = await show(
    <ViewToolbar
      label="Scene"
      game={false}
      zoom="fit"
      onZoom={() => {}}
      start={<ToolbarButton aria-label="First">1</ToolbarButton>}
      tools={<Toggle aria-label="Second">2</Toggle>}
    />,
  );
  const stops = [...box.querySelectorAll<HTMLElement>("button, input")].filter(
    (el) => el.tabIndex === 0,
  );
  expect(stops.map((el) => el.getAttribute("aria-label"))).toEqual(["First"]);
  const right = () =>
    act(async () => {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
    });
  await act(async () => stops[0]!.focus());
  await right();
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Second");
  await right();
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Zoom");
  await close();
});

test("follows the pointer, and stays where it was when the pointer leaves", async () => {
  const { box, close } = await show(
    <PointerHint label="Details">
      <button type="button">Row</button>
    </PointerHint>,
  );
  const row = box.querySelector("button")!;
  await rest(row);
  const frame = () => act(() => new Promise((done) => setTimeout(done, 40)));
  const left = () => (tip() as HTMLElement).style.left;
  const before = left();
  await act(async () =>
    row.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        clientX: 90,
        clientY: 30,
        pointerType: "mouse",
      }),
    ),
  );
  await frame();
  const moved = left();
  expect(moved).not.toBe(before);
  const hint = tip() as HTMLElement;
  await act(async () => {
    row.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, pointerType: "mouse" }));
    row.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }));
  });
  await frame();
  expect(hint.style.left).toBe(moved);
  await close();
});

test("stays put while Shift is held, and follows again after", async () => {
  const { box, close } = await show(
    <PointerHint label="Details">
      <button type="button">Row</button>
    </PointerHint>,
  );
  const row = box.querySelector("button")!;
  await rest(row);
  const left = () => (tip() as HTMLElement).style.left;
  const move = async (clientX: number, shiftKey: boolean) => {
    const at = { bubbles: true, clientX, clientY: 30, pointerType: "mouse", shiftKey };
    await act(async () => row.dispatchEvent(new PointerEvent("pointermove", at)));
    await act(() => new Promise((done) => setTimeout(done, 40)));
  };
  const before = left();
  await move(90, true);
  expect(left()).toBe(before);
  await move(90, false);
  expect(left()).not.toBe(before);
  await close();
});

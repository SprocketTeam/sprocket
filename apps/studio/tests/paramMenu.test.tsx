// @vitest-environment jsdom
import { b, types } from "@sprocket/lang";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vite-plus/test";
import type { ParamRequest } from "../src/blocks/definitions.ts";
import { ParamMenu } from "../src/editor/canvas/ParamMenu.tsx";

vi.hoisted(() => {
  Object.assign(globalThis, {
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
});

vi.mock("../src/editor/canvas/blockColors.ts", () => ({ blockColorStyle: () => ({}) }));

const wait = (ms = 60) => act(async () => void (await new Promise((done) => setTimeout(done, ms))));

test("the type's list opens and picks a type while the menu stays open", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Element.prototype.getAnimations = () => [];
  Element.prototype.checkVisibility = () => true;
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.scrollTo = () => {};
  const chip = document.body.appendChild(document.createElement("div"));
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const onClose = vi.fn();
  const set = vi.fn();
  const request = {
    param: { name: "speed", type: types.number },
    anchor: () => chip,
    taken: [],
    colors: {},
    set,
    move: () => {},
    remove: () => {},
    canToggleDefault: true,
  } as unknown as ParamRequest;
  await act(async () =>
    root.render(<ParamMenu request={request} program={b.program({})} onClose={onClose} />),
  );
  await wait();
  const press = async (el: Element) => {
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"])
      await act(async () => {
        const Kind = type.startsWith("pointer") ? PointerEvent : MouseEvent;
        el.dispatchEvent(
          new Kind(type, {
            bubbles: true,
            cancelable: true,
            button: 0,
            detail: 1,
            pointerType: "mouse",
          } as PointerEventInit),
        );
        if (type === "mousedown") (el as HTMLElement).focus();
      });
    await wait();
  };
  await press(document.getElementById("param-type")!);
  expect((document.activeElement as HTMLInputElement).placeholder).toBe("Search types…");
  const text = [...document.querySelectorAll("[role=option]")].find((o) =>
    /^(string|text)$/i.test(o.textContent!.trim()),
  );
  expect(onClose).not.toHaveBeenCalled();
  await press(text!);
  expect(set).toHaveBeenCalledWith(expect.objectContaining({ type: types.text }));
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});

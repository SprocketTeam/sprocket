// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { CanvasText } from "../src/editor/panels/sprite/CanvasText.tsx";
import { shapeAt } from "../src/editor/panels/sprite/vectorDraft.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
afterEach(() => document.body.replaceChildren());

test("a double-click on a text finds it, though the pointer is on one of its lines", () => {
  document.body.innerHTML = `<svg><text data-shape="title"><tspan>Hello</tspan></text></svg>`;
  const [svg, line] = [document.querySelector("svg")!, document.querySelector("tspan")!];
  expect(shapeAt({ elementsFromPoint: () => [line, svg] }, 0, 0)).toBe("title");
  expect(shapeAt({ elementsFromPoint: () => [svg] }, 0, 0)).toBeUndefined();
});

test("a text's box is as wide as the text at every zoom, and Escape and Enter end it", () => {
  const [onConfirm, onCancel] = [vi.fn(), vi.fn()];
  const at = document.body.appendChild(document.createElement("div"));
  act(() =>
    createRoot(at).render(
      <CanvasText
        x={1}
        y={2}
        width={30}
        value="Hi"
        onChange={() => {}}
        onConfirm={onConfirm}
        onCancel={onCancel}
        style={{}}
      />,
    ),
  );
  const input = at.querySelector("input")!;
  expect(input.className).not.toMatch(/(^| )min-w-(?!0)|dark:bg-input/);
  const press = (key: string) =>
    act(() => void input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
  press("Escape");
  expect([onCancel.mock.calls.length, onConfirm.mock.calls.length]).toEqual([1, 0]);
  press("Enter");
  expect(onConfirm).toHaveBeenCalledOnce();
});

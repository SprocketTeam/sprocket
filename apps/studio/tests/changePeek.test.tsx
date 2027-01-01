// @vitest-environment jsdom
import { EditorView } from "@codemirror/view";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vite-plus/test";
import { ChangePeek } from "../src/editor/scene/ChangePeek.tsx";

vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => undefined }));

vi.hoisted(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  globalThis.matchMedia ??= () =>
    ({ matches: false, addEventListener() {}, removeEventListener() {} }) as never;
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
});

test("removed lines are read-only code, and Escape in them closes the peek", async () => {
  const close = vi.fn();
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const change = { from: 1, to: 1, kind: "modified" as const, removed: ["let a = 1;", "", "a++;"] };
  const peek = { change, index: 0, total: 1, editable: true, step() {}, revert() {}, close };
  await act(async () => root.render(<ChangePeek peek={peek} />));
  const view = EditorView.findFromDOM(box.querySelector<HTMLElement>(".cm-editor")!)!;
  expect(view.state.doc.toString()).toBe("let a = 1;\n\na++;");
  expect(view.state.readOnly).toBe(true);
  expect(view.contentDOM.getAttribute("aria-label")).toBe("Removed lines (read-only)");
  expect(box.querySelectorAll(".cm-line.cm-sp-removed")).toHaveLength(3);
  await act(
    async () =>
      void view.contentDOM.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      ),
  );
  expect(close).toHaveBeenCalledOnce();
  await act(async () => root.unmount());
});

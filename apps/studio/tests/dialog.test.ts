// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { Dialog, DialogContent, DialogLoading } from "@sprocket/ui/chrome/dialog";

let root: Root;

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  root = createRoot(document.body.appendChild(document.createElement("div")));
});

afterEach(() => act(() => root.unmount()));

const popup = () => document.querySelector<HTMLElement>("[data-slot=dialog-content]");

function render(open: boolean, content: string | null, hold = false) {
  const inside = content === null ? createElement(DialogLoading) : content;
  // Holds the exit animation, so the closing dialog can be looked at.
  Element.prototype.getAnimations = () =>
    hold ? [{ finished: new Promise(() => {}) } as unknown as Animation] : [];
  act(() =>
    root.render(
      createElement(Dialog, { open }, createElement(DialogContent, null, open && inside)),
    ),
  );
}

test("a dialog waits for its first content, and later loading doesn't hide it", () => {
  render(true, null);
  expect(popup()!.dataset.waiting).toBe("true");
  expect(document.querySelector("[data-slot=dialog-waiting]")).not.toBeNull();
  render(true, "Ready");
  expect(popup()!.dataset.waiting).toBeUndefined();
  render(true, null);
  expect(popup()!.dataset.waiting).toBeUndefined();
});

test("a dialog with nothing to load shows at once", () => {
  render(true, "Ready");
  expect(popup()!.dataset.waiting).toBeUndefined();
  render(true, null);
  expect(popup()!.dataset.waiting).toBeUndefined();
});

test("a closing dialog keeps its content until it's gone", () => {
  render(true, "Ready", true);
  render(false, null, true);
  expect(popup()?.textContent).toContain("Ready");
});

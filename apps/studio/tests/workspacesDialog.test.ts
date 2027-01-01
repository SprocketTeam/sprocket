// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vite-plus/test";

vi.hoisted(() => {
  const list = { matches: false, addEventListener() {}, removeEventListener() {} };
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    matchMedia: () => list,
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
});

vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => undefined }));

import { WorkspacesDialog } from "../src/editor/shell/WorkspaceMenu.tsx";
import { getWorkspace, openWorkspaces, savedWorkspaces } from "../src/editor/shell/workspaces.ts";

const button = (name: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent!.trim() === name)!;
const press = (name: string) => act(async () => button(name).click());
const checkbox = (label: string) => {
  const found = [...document.querySelectorAll("label")].find((l) => l.textContent === label)!;
  return document.getElementById(found.htmlFor)!;
};

test("duplicates Basic, lists the copy under Custom, and saves what changes in it", async () => {
  const errors = vi.spyOn(console, "error");
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(createElement(WorkspacesDialog)));
  await act(async () => openWorkspaces({ select: "basic" }));
  const headings = () => [...document.querySelectorAll("section h3")].map((h) => h.textContent);
  expect(headings()).toEqual(["Built-in"]);
  await press("Duplicate");
  expect(headings()).toEqual(["Built-in", "Custom"]);
  expect(savedWorkspaces().map((w) => w.name)).toEqual(["Basic copy"]);
  expect(document.querySelector("[aria-current]")!.getAttribute("data-slot")).toBe("item");
  expect(document.body.textContent).not.toContain("Sprocket Cloud");
  expect(checkbox("Mixer").getAttribute("aria-checked")).toBe("false");
  await act(async () => checkbox("Mixer").click());
  await act(async () => checkbox("Search").click());
  await press("Save");
  expect(getWorkspace("Basic copy")!.features).toEqual({
    hidePanels: ["signals", "debugger"],
    hideCommands: ["git.stageAll", "git.unstageAll"],
    settings: { "editor.splitViews": false },
    keepOpenEditors: true,
    views: { sideViews: ["explorer", "scm", "extensions"] },
  });
  expect(errors.mock.calls.map((c) => String(c[0]))).toEqual([]);
  await act(async () => root.unmount());
});

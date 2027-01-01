// @vitest-environment jsdom
import type { DockviewApi } from "dockview-react";
import { afterEach, expect, test, vi } from "vite-plus/test";

vi.hoisted(() => {
  const list = { matches: false, addEventListener() {}, removeEventListener() {} };
  Object.assign(globalThis, { matchMedia: () => list });
});

import {
  currentDock,
  detachDock,
  keepDock,
  syncScriptTabs,
} from "../src/editor/shell/dock/dock.ts";

const dock = (id: string) => {
  const removePanel = vi.fn(() => {
    throw new Error("invalid operation: resource already disposed");
  });
  return { panels: [{ id, title: "" }], removePanel } as unknown as DockviewApi;
};

afterEach(() => {
  const now = currentDock();
  if (now) detachDock(now);
});

test("nothing touches the last project's dock once its editor is gone", () => {
  const old = dock("script:from-the-last-project");
  keepDock(old);
  expect(() => syncScriptTabs()).toThrow("already disposed");
  detachDock(old);
  expect(() => syncScriptTabs()).not.toThrow();

  // The next one can be ready before the old one leaves.
  const next = dock("welcome");
  keepDock(next);
  detachDock(old);
  expect(currentDock()).toBe(next);
});

// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vite-plus/test";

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

const file = (id: string, name: string, folder?: string) => ({
  id,
  name,
  folder,
  program: { id: `${id}-program`, body: [] },
});

test("chips narrow Problems to files and folders, and typed text to messages", async () => {
  const { store } = await import("../src/project/store.ts");
  const { inScope, problemPlaces, problemScope } = await import("../src/editor/shell/problems.ts");
  const { ProblemsPanel } = await import("../src/editor/panels/ProblemsPanel.tsx");
  const project = {
    ...store.state.project,
    folders: [
      { id: "enemies", name: "Enemies" },
      { id: "bosses", name: "Bosses", parent: "enemies" },
    ],
    files: [file("hero", "Hero"), file("dragon", "Dragon", "bosses")],
  } as never;
  expect(problemPlaces(project, ["hero", "dragon"])).toEqual({
    files: [
      { id: "dragon", name: "Dragon.ts" },
      { id: "hero", name: "Hero.ts" },
    ],
    folders: [
      { id: "bosses", name: "Bosses" },
      { id: "enemies", name: "Enemies" },
    ],
  });
  expect(inScope(project, "dragon", ["enemies"])).toBe(true);
  expect(inScope(project, "hero", ["enemies"])).toBe(false);

  const analysis = (message: string) => ({
    checked: { diagnostics: [{ nodeId: message, message }] },
    aliases: new Map(),
    statementOf: new Map(),
  });
  store.state = {
    ...store.state,
    project,
    analyses: { hero: analysis("hero speed"), dragon: analysis("dragon fire") } as never,
  };
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  await act(async () => root.render(<ProblemsPanel />));
  const rows = () => [...box.querySelectorAll("li")].map((li) => li.textContent);
  expect(rows()).toHaveLength(2);

  await act(async () => problemScope.set(["enemies"]));
  expect(rows()).toHaveLength(1);
  expect(rows()[0]).toContain("dragon fire");
  await act(async () => box.querySelector<HTMLElement>('[aria-label="Remove Enemies"]')!.click());
  expect(rows()).toHaveLength(2);

  const input = box.querySelector<HTMLInputElement>('input[aria-label="Filter problems"]')!;
  await act(async () => {
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "speed");
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
  });
  expect(rows()).toHaveLength(1);
  await act(async () => input.blur());
  expect(input.value).toBe("speed");
  expect(rows()[0]).toContain("hero speed");
  await act(async () => root.unmount());
});

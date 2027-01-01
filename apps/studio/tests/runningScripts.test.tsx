// @vitest-environment jsdom
import { b } from "@sprocket/lang";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vite-plus/test";
import { createNode } from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { store } from "../src/project/store.ts";
import { attach, oneScene } from "./project.ts";

vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => undefined }));

const at = vi.hoisted(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  globalThis.matchMedia ??= () =>
    ({ matches: false, addEventListener() {}, removeEventListener() {} }) as never;
  return { session: null as unknown };
});
vi.mock("../src/editor/scene/runner.ts", async (actual) => ({
  ...(await actual<object>()),
  currentSession: () => at.session,
}));

const { Debugger } = await import("../src/editor/panels/Debugger.tsx");

test("the Debugger shows a running app's script variables as they change, and changes one", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const root = createNode("Container", "Main");
  attach(root, {
    id: "main",
    name: "Counter",
    program: b.program({ globals: [b.let("count", b.num(1))], scripts: [] }),
  });
  const project = oneScene(root);
  store.openWorkspace("running-scripts", () => project);
  const session = new AppSession(project, { print() {}, error() {}, info() {} } as never);
  at.session = session;
  session.run();

  const box = document.body.appendChild(document.createElement("div"));
  const view = createRoot(box);
  await act(async () => view.render(<Debugger />));
  const section = () => box.querySelector("section[aria-label='Counter.ts on Main']");
  expect(section()).toBeNull();

  await act(async () => store.setRunning(true));
  expect(section()?.textContent).toContain("count1");
  session.scripts[0]!.runtime.writeGlobal("count", 7);
  await act(async () => vi.advanceTimersByTime(200));
  expect(section()?.textContent).toContain("count7");

  const row = section()!.querySelector("[role=treeitem] button")!;
  await act(async () => row.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  const input = section()!.querySelector("input")!;
  input.value = "12";
  await act(
    async () =>
      void input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  expect(session.scripts[0]!.runtime.readGlobal("count")).toBe(12);
  expect(section()?.textContent).toContain("count12");

  await act(async () => store.setRunning(false));
  expect(section()).toBeNull();
  await act(async () => view.unmount());
  vi.useRealTimers();
});

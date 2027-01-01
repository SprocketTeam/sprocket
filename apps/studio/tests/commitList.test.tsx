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

test("a commit opens to the files it changed", async () => {
  const { git } = await import("../src/project/git/session.ts");
  const { SidebarProvider } = await import("@sprocket/ui/chrome/sidebar");
  const { CommitItem } = await import("../src/editor/sidebar/sourceControl/CommitList.tsx");
  vi.spyOn(git, "changesIn").mockResolvedValue([
    { path: "files/Player.blocks.json", kind: "modified" },
  ] as never);
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const commit = { oid: "abc", message: "Add a player", author: "A", time: 0, parents: [] };
  await act(async () =>
    root.render(
      <SidebarProvider>
        <CommitItem commit={commit} now={1} />
      </SidebarProvider>,
    ),
  );
  await act(async () => box.querySelector<HTMLElement>("[aria-expanded]")!.click());
  expect(box.querySelector("[data-slot=row-list-item], [data-key]")?.textContent).toContain(
    "Player",
  );
  await act(async () => root.unmount());
});

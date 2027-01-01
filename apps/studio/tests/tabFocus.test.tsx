// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vite-plus/test";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";

vi.hoisted(() => {
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
});

test("the arrow keys pass a tab whose panel focuses its field, and a click on it doesn't", () => {
  const at = document.body.appendChild(document.createElement("div"));
  act(() =>
    createRoot(at).render(
      <Tabs defaultValue="file">
        <TabsList>
          <TabsTrigger value="file">File</TabsTrigger>
          <TabsTrigger value="url">URL</TabsTrigger>
          <TabsTrigger value="asset">Asset</TabsTrigger>
        </TabsList>
        <TabsContent value="file">A file</TabsContent>
        <TabsContent value="url">
          <input autoFocus />
        </TabsContent>
        <TabsContent value="asset">An asset</TabsContent>
      </Tabs>,
    ),
  );
  const tabs = [...at.querySelectorAll<HTMLElement>("[role=tab]")];
  const now = () => document.activeElement?.textContent || document.activeElement?.tagName;
  const right = () =>
    act(
      () =>
        void document.activeElement!.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
        ),
    );
  act(() => tabs[0]!.focus());
  right();
  expect(now()).toBe("URL");
  right();
  expect(now()).toBe("Asset");
  act(() => {
    tabs[1]!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    tabs[1]!.click();
  });
  expect(now()).toBe("INPUT");
});

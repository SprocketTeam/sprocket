// @vitest-environment jsdom
import "./blockCanvas.ts";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vite-plus/test";

vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => null }));

import { previewOfState } from "../src/blocks/preview.ts";
import { setup } from "../src/blocks/workspace.ts";
import { BlockPreview } from "../src/editor/canvas/BlockPreview.tsx";
import "../src/extensions/themes.ts";
import { previewThemes, shownTheme } from "../src/theme.ts";

const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 150)));

test("a picture on screen follows a block style with the same base", async () => {
  setup();
  await settle();
  const { blocks } = shownTheme();
  const svg = previewOfState({ type: "sp_when_started" }, blocks.base)!;
  const div = document.body.appendChild(document.createElement("div"));
  const root = createRoot(div);
  await act(async () => root.render(createElement(BlockPreview, { svg })));
  const fill = () => div.querySelector(".blocklyPath")!.getAttribute("fill");
  const before = fill();
  expect(before).toBe(blocks.categories.event.primary.toLowerCase());

  const event = { primary: "#123456", secondary: "#123456", tertiary: "#654321" };
  previewThemes({ blocks: { ...blocks, categories: { ...blocks.categories, event } } });
  await settle();
  expect(fill()).toBe("#123456");

  previewThemes(null);
  await settle();
  expect(fill()).toBe(before);
  await act(async () => root.unmount());
});

// @vitest-environment jsdom
import "./blockCanvas.ts";
import { b } from "@sprocket/lang";
import * as Blockly from "blockly/core";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => null }));

import { openAdd, openInsert } from "../src/blocks/workspace.ts";
import { BlockEditor } from "../src/editor/canvas/BlockEditor.tsx";
import { createNode } from "../src/project/model.ts";
import { store } from "../src/project/store.ts";
import { attach, oneScene } from "./project.ts";

let root: Root;
let workspace: Blockly.WorkspaceSvg;
let opened = 0;
const wait = (ms = 100) => act(() => new Promise<void>((done) => setTimeout(done, ms)));
const types = () => workspace.getAllBlocks(false).map((block) => block.type);
const canvas = () => workspace.getParentSvg().querySelector(".blocklyMainBackground")!;
const menus = () => [...document.querySelectorAll("[role=menu]")];

beforeEach(async () => {
  store.openWorkspace(`block-editor-${++opened}`, () => {
    const program = b.program({
      scripts: [b.onStart([b.do(b.call("print", b.text("hi"))), b.do(b.call("print", b.hole()))])],
    });
    return oneScene(
      attach(createNode("Group2D", "World"), { id: `s${opened}`, name: "World", program }),
    );
  });
  const div = document.body.appendChild(document.createElement("div"));
  root = createRoot(div);
  await act(async () => root.render(createElement(BlockEditor, { scriptId: `s${opened}` })));
  await wait();
  workspace = Blockly.common
    .getAllWorkspaces()
    .find(
      (w): w is Blockly.WorkspaceSvg =>
        w instanceof Blockly.WorkspaceSvg && div.contains(w.getParentSvg()),
    )!;
});
afterEach(async () => {
  await act(async () => root.unmount());
  await wait();
});

const pointer = (type: string, x: number, y: number, button = 0) =>
  act(async () => {
    const at = { clientX: x, clientY: y, button, bubbles: true, cancelable: true };
    canvas().dispatchEvent(new PointerEvent(type, { ...at, pointerId: 1, pointerType: "mouse" }));
  });

async function press(x: number, y: number, button = 0) {
  await pointer("pointerdown", x, y, button);
  const at = { clientX: x, clientY: y, button, bubbles: true, cancelable: true };
  if (button) await act(async () => void canvas().dispatchEvent(new MouseEvent("contextmenu", at)));
  await pointer("pointerup", x, y, button);
  if (!button) await act(async () => void canvas().dispatchEvent(new MouseEvent("click", at)));
  await wait();
}

/** Picks the first block that the open menu finds. */
async function pick(query: string) {
  const input = document.querySelector<HTMLInputElement>("input[role=combobox]")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, query);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await wait();
  await act(async () => document.querySelector<HTMLElement>("[role=option]")!.click());
}

async function add(query: string, x: number, y: number) {
  await pointer("pointermove", x, y);
  await act(async () => void openAdd(workspace));
  await wait();
  await pick(query);
}

test("the right-click that drops a block just added opens a menu too", async () => {
  await add("wait", 300, 300);
  await wait();
  await press(400, 400, 2);
  expect(types()).toContain("sp_number");
  expect(menus()).toHaveLength(1);
});

test("one undo right after the drop takes an added block back", async () => {
  const before = types();
  await add("wait", 300, 300);
  await wait();
  await pointer("pointermove", 400, 400);
  await press(400, 400);
  expect(types()).not.toEqual(before);
  act(
    () =>
      void document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }),
      ),
  );
  await wait();
  expect(types()).toEqual(before);
});

test("a new function goes where the menu was opened, and the canvas stays put", async () => {
  const scroll = [workspace.scrollX, workspace.scrollY];
  const at = Blockly.utils.svgMath.screenToWsCoordinates(
    workspace,
    new Blockly.utils.Coordinate(300, 300),
  );
  await add("function", 300, 300);
  await wait();
  const [made] = workspace.getBlocksByType("sp_function", false);
  const { x, y } = made!.getRelativeToSurfaceXY();
  expect([Math.round(x), Math.round(y)]).toEqual([Math.round(at.x), Math.round(at.y)]);
  expect([workspace.scrollX, workspace.scrollY]).toEqual(scroll);
});

test("what's typed right after a pick goes in the new block's slot", async () => {
  await act(async () => {
    Blockly.getFocusManager().focusNode(workspace.getTopBlocks(false)[0]!);
    openInsert(workspace);
  });
  await wait();
  await pick("wait");
  const box = document.activeElement as HTMLInputElement;
  expect(box.className).toContain("blocklyHtmlInput");
  await wait();
  expect(document.activeElement).toBe(box);
  await act(async () => {
    box.value = "25";
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  await wait();
  expect(workspace.getBlocksByType("sp_number", false)[0]!.getFieldValue("NUM")).toBe(25);
});

/** Blockly's list of blocks waiting to render, which it keeps to itself. */
function renderQueue(block: Blockly.BlockSvg) {
  const add = vi.spyOn(Set.prototype, "add");
  void block.queueRender();
  const queue = add.mock.contexts[add.mock.calls.findIndex(([value]) => value === block)];
  add.mockRestore();
  return queue as Set<Blockly.BlockSvg>;
}

test("the render queue lets go of blocks that are gone", async () => {
  const queue = renderQueue(workspace.getTopBlocks(false)[0]!);
  await add("print", 300, 300);
  await wait();
  await press(400, 400);
  for (const block of workspace.getTopBlocks(false)) block.dispose(false);
  await wait();
  expect([...queue].map((block) => block.type)).toEqual([]);
});

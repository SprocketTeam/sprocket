// @vitest-environment jsdom
import {
  b,
  registerExtension,
  types,
  unregisterExtension,
  type Expr,
  type Extension,
} from "@sprocket/lang";
import * as Blockly from "blockly/core";
import * as En from "blockly/msg/en";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vite-plus/test";
import { registerBlocks, registerExtensionBlocks } from "../src/blocks/definitions.ts";
import { enableReporting } from "../src/blocks/report.ts";
import { exprBlock } from "../src/blocks/serialize.ts";
import { BlockQuestionDialog } from "../src/editor/scene/BlockQuestionDialog.tsx";
import { blockQuestions, questions } from "../src/editor/scene/questions.ts";
import { run, stop } from "../src/editor/scene/runner.ts";
import { createNode } from "../src/project/model.ts";
import { store } from "../src/project/store.ts";
import { attach, oneScene } from "./project.ts";

vi.hoisted(() => {
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  });
  const box = () => ({ x: 0, y: 0, width: 40, height: 20 });
  Object.assign(SVGElement.prototype, { getBBox: box, getComputedTextLength: () => 40 });
  Element.prototype.getAnimations = () => [];
});

let settle: { resolve(value: string): void; reject(error: Error): void };
let asked = 0;
const slow = {
  id: "test.slow",
  name: "Slow",
  module: "@test/slow",
  blocks: [
    {
      opcode: "slow",
      kind: "reporter",
      text: "slow",
      doc: "Slow.",
      args: {},
      returns: types.text,
      async: true,
      print: { code: "slow()" },
    },
  ],
  behaviors: {
    slow: {
      run: () => {
        asked++;
        return new Promise((resolve, reject) => (settle = { resolve, reject }));
      },
    },
  },
} as unknown as Extension;

beforeAll(() => {
  Blockly.setLocale(En as unknown as Record<string, string>);
  registerBlocks();
  registerExtension(slow);
  registerExtensionBlocks(slow);
  return () => unregisterExtension(slow.id);
});

let clean = () => {};
afterEach(() => clean());
let opened = 0;

/** A canvas with one reporter on it. */
async function canvas(expr: Expr) {
  store.openWorkspace(`click-reporter-${++opened}`, () => {
    const root = createNode("Group2D", "World");
    attach(root, { id: "s", name: "World", program: b.program({}) });
    return oneScene(root);
  });
  const div = document.body.appendChild(document.createElement("div"));
  const workspace = Blockly.inject(div, {});
  const block = Blockly.serialization.blocks.append(
    exprBlock(expr) as Blockly.serialization.blocks.State,
    workspace,
  ) as Blockly.BlockSvg;
  const stopReporting = enableReporting(workspace, "s");
  clean = () => {
    stopReporting();
    workspace.dispose();
    div.remove();
    clean = () => {};
  };
  const click = (on = block) => {
    const Click = Blockly.Events.get(Blockly.Events.CLICK) as typeof Blockly.Events.Click;
    workspace.fireChangeListener(new Click(on, workspace.id, "block" as never));
  };
  // Making the block is an edit, and Blockly tells about it later.
  await settled();
  return { block, workspace, click, stopReporting };
}

const bubble = () => document.querySelector<HTMLElement>(".sp-report");
const isWaiting = (block: Blockly.BlockSvg) => block.getSvgRoot().classList.contains("sp-waiting");
const settled = () => new Promise((done) => setTimeout(done, 40));
const confirm = () => b.call("confirm", b.text("Sure?"));

const nothingLeft = (block: Blockly.BlockSvg) => {
  expect(blockQuestions.get()).toEqual([]);
  expect(bubble()).toBeNull();
  expect(isWaiting(block)).toBe(false);
};

test("a plain reporter shows its value without waiting", async () => {
  const { block, click } = await canvas(b.op(b.num(2), "+", b.num(3)));
  click();
  expect(isWaiting(block)).toBe(false);
  await settled();
  expect(bubble()?.textContent).toBe("5");
});

test("a typed-in value has no bubble, because it shows its value", async () => {
  const { click } = await canvas(b.num(2));
  click();
  await settled();
  expect(bubble()).toBeNull();
});

test("confirm waits, and the answer is its value", async () => {
  const { block, click } = await canvas(confirm());
  click();
  expect(isWaiting(block)).toBe(true);
  expect(bubble()?.dataset.waiting).toBe("");
  expect(questions.get()).toEqual([]);
  const [question] = blockQuestions.get();
  if (question?.kind !== "confirm") throw new Error("No question");
  question.answer(true);
  await settled();
  expect(isWaiting(block)).toBe(false);
  expect(bubble()?.textContent).toBe("true");
});

test("the popup leaves the studio usable, and what's typed is the value", async () => {
  const { click } = await canvas(b.op(b.text("Hi "), "+", b.call("ask", b.text("Name?"))));
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  act(() => root.render(createElement(BlockQuestionDialog)));
  await act(async () => click());
  const popup = document.querySelector("[data-slot=dialog-content]")!;
  expect(popup.textContent).toContain("Name?");
  expect(document.querySelector("[data-slot=dialog-backdrop]")).toBeNull();
  const input = popup.querySelector("input")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Ana");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    popup.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
    await settled();
  });
  expect(bubble()?.textContent).toBe("Hi Ana");
  act(() => root.unmount());
});

test("clicking again cancels, and a late answer shows nothing", async () => {
  const { block, click } = await canvas(confirm());
  click();
  const [question] = blockQuestions.get();
  click();
  nothingLeft(block);
  question!.answer();
  await settled();
  nothingLeft(block);

  // The next click asks again.
  click();
  expect(blockQuestions.get()).toHaveLength(1);
});

test("an extension's promise: its value, its error, and a late answer", async () => {
  const { block, click } = await canvas(b.extValue("test.slow", "slow", {}, []));
  click();
  expect(isWaiting(block)).toBe(true);
  settle.resolve("done");
  await settled();
  expect(bubble()?.textContent).toBe("done");

  click();
  settle.reject(new Error("No answer."));
  await settled();
  expect(bubble()?.textContent).toBe("No answer.");
  expect(bubble()?.dataset.error).toBe("");

  click();
  click();
  settle.resolve("late");
  await settled();
  nothingLeft(block);
  expect(asked).toBe(3);
});

test("changing or deleting the block, leaving the script, and closing the project cancel", async () => {
  const ways: ((at: Awaited<ReturnType<typeof canvas>>) => void)[] = [
    ({ block, workspace }) => {
      const Move = Blockly.Events.get(Blockly.Events.BLOCK_MOVE) as typeof Blockly.Events.BlockMove;
      workspace.fireChangeListener(new Move(block));
    },
    ({ block }) => block.dispose(),
    ({ stopReporting }) => stopReporting(),
    () => store.openWorkspace(`click-reporter-${++opened}`, () => oneScene(null)),
  ];
  for (const way of ways) {
    const at = await canvas(confirm());
    at.click();
    expect(blockQuestions.get()).toHaveLength(1);
    way(at);
    await settled();
    nothingLeft(at.block);
    clean();
  }
});

test("in a running project the popup is the block's, and Stop cancels", async () => {
  const { block, click } = await canvas(confirm());
  run();
  expect(store.state.running).toBe(true);
  click();
  expect(blockQuestions.get()).toHaveLength(1);
  expect(questions.get()).toEqual([]);
  stop("discard");
  nothingLeft(block);
  await settled();
  nothingLeft(block);
});

test("clicking leaves the undo history alone", async () => {
  const { block, workspace, click } = await canvas(confirm());
  const before = workspace.getUndoStack().length;
  click();
  click();
  click();
  blockQuestions.get()[0]!.answer();
  await settled();
  expect(bubble()?.textContent).toBe("false");
  expect(isWaiting(block)).toBe(false);
  expect(workspace.getUndoStack()).toHaveLength(before);
});

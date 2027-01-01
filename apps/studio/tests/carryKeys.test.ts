// @vitest-environment jsdom
import "./blockCanvas.ts";
import { installBlocklyChrome, pickUp } from "@sprocket/ui/blockly";
import * as Blockly from "blockly/core";
import * as messages from "blockly/msg/en";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";

Blockly.setLocale(messages as never);
installBlocklyChrome();
// Blockly animates a dropped block's outline, which jsdom can't.
Object.assign(SVGElement.prototype, { beginElement() {} });
Blockly.defineBlocksWithJsonArray([
  { type: "carry_hat", message0: "start", nextStatement: null },
  { type: "carry_step", message0: "step", previousStatement: null, nextStatement: null },
]);

let workspace: Blockly.WorkspaceSvg;
let hat: Blockly.BlockSvg;
let held: Blockly.BlockSvg;

const make = (type: string) => {
  const block = workspace.newBlock(type);
  block.initSvg();
  block.render();
  return block;
};
const press = (key: string, options = {}) =>
  document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...options }));

beforeEach(() => {
  const box = document.body.appendChild(document.createElement("div"));
  workspace = Blockly.inject(box, { renderer: "zelos" });
  hat = make("carry_hat");
  held = make("carry_step");
  pickUp(held, new PointerEvent("pointermove", { clientX: 300, clientY: 300 }));
});
afterEach(async () => {
  Blockly.Events.setGroup(false);
  // Blockly brings a dropped block to the front on a timer, which fails on a closed canvas.
  await new Promise((resolve) => setTimeout(resolve, Blockly.config.bumpDelay + 50));
  workspace.dispose();
  document.body.replaceChildren();
});

test("Enter drops the held block, but not while the Enter that picked it is still down", () => {
  press("Enter", { repeat: true });
  expect(held.isDragging()).toBe(true);
  press("Enter");
  expect(held.isDragging()).toBe(false);
  expect(held.isDeadOrDying()).toBe(false);
  expect(Blockly.Events.getGroup()).toBe("");
});

test("an arrow goes on by keyboard, and finishing connects the block", async () => {
  press("ArrowDown");
  expect(Blockly.KeyboardMover.mover.isMoving()).toBe(true);
  Blockly.KeyboardMover.mover.finishMove();
  await Promise.resolve();
  expect(held.getPreviousBlock()).toBe(hat);
  expect(Blockly.Events.getGroup()).toBe("");
});

test("cancelling the keyboard move deletes the new block", () => {
  press("ArrowDown");
  Blockly.KeyboardMover.mover.abortMove();
  expect(held.isDeadOrDying()).toBe(true);
});

test("a press finishes the keyboard move", () => {
  press("ArrowDown");
  window.dispatchEvent(new PointerEvent("pointerdown"));
  expect(Blockly.KeyboardMover.mover.isMoving()).toBe(false);
  expect(held.isDeadOrDying()).toBe(false);
});

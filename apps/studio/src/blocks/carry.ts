import { pickUp } from "@sprocket/ui/blockly";
import * as Blockly from "blockly/core";

type Options = NonNullable<Parameters<typeof pickUp>[3]>;

/** Holds a new block under the pointer until a press drops it. A right press opens its menu too. */
export function carryBlock(block: Blockly.BlockSvg, from: PointerEvent, options: Options = {}) {
  let press: PointerEvent | null = null;
  // Ahead of the drop, which keeps the press from Blockly.
  window.addEventListener("pointerdown", (e) => (press = e), { capture: true, once: true });
  pickUp(block, from, true, {
    ...options,
    onDrop: () => {
      options.onDrop?.();
      if (!press || !Blockly.browserEvents.isRightButton(press)) return;
      // The drop waits to swallow the press's click, and a right press has none: it would take the
      // menu's first one picked by keyboard.
      window.dispatchEvent(new MouseEvent("click"));
      if (!block.isDeadOrDying()) block.showContextMenu(press);
    },
  });
}

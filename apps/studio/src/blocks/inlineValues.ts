import type * as Blockly from "blockly/core";
import type { InlineValue } from "../project/inlineValues.ts";
import { formatValue } from "./formatValue.ts";

const LONGEST = 40;

/** `score = 3, name = "Ada"`, each value cut to a readable length. */
export function inlineText(values: InlineValue[]) {
  return values
    .map(([name, value]) => {
      const text = formatValue(value, true);
      return `${name} = ${text.length > LONGEST ? `${text.slice(0, LONGEST)}…` : text}`;
    })
    .join(", ");
}

/** Writes each block's values to its right, in place of the ones from the last pause. */
export function showInlineValues(
  workspace: Blockly.WorkspaceSvg,
  shown: ReadonlyMap<string, InlineValue[]>,
) {
  for (const old of workspace.getCanvas().querySelectorAll(".sp-inline-value")) old.remove();
  for (const [blockId, values] of shown) {
    const block = workspace.getBlockById(blockId);
    if (!block) continue;
    const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
    label.setAttribute("class", "sp-inline-value");
    label.setAttribute("x", String(block.width + 12));
    // A block with others inside is tall; its first row is where it's read.
    label.setAttribute("y", String(Math.min(block.height / 2, 24)));
    label.textContent = inlineText(values);
    block.getSvgRoot().append(label);
  }
}

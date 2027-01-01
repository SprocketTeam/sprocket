import * as Blockly from "blockly/core";
import { tintCss } from "../settings/themes.ts";
import { shownTheme } from "../theme.ts";
import { blockColors } from "./definitions.ts";

let ready = false;

function blockOf(element: Element): Blockly.BlockSvg | null {
  if (element instanceof Blockly.BlockSvg) return element;
  const field = element as Partial<Blockly.Field>;
  return field.getSourceBlock?.() instanceof Blockly.BlockSvg
    ? (field.getSourceBlock() as Blockly.BlockSvg)
    : null;
}

export function installTooltips() {
  if (ready) return;
  ready = true;
  Blockly.Tooltip.setCustomTooltip((div, element) => {
    const box = div as HTMLElement;
    const text = Blockly.Tooltip.getTooltipOfObject(element);
    const block = blockOf(element);
    box.textContent = text;
    const colors = blockColors(block);
    if (!colors) {
      box.removeAttribute("data-block");
      for (const name of ["--tip-bg", "--tip-edge", "--tip-text"]) box.style.removeProperty(name);
      return;
    }
    // The same tints as the block's dropdown popups (`blockColorStyle`).
    const { dropdown } = shownTheme().blocks;
    box.dataset.block = "";
    box.style.setProperty(
      "--tip-bg",
      tintCss(dropdown.background, colors.primary, colors.tertiary),
    );
    box.style.setProperty("--tip-edge", tintCss(dropdown.border, colors.primary, colors.tertiary));
    box.style.setProperty("--tip-text", dropdown.text);
  });
}

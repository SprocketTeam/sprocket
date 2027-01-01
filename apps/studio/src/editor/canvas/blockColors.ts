import type { CSSProperties } from "react";
import type { BlockColors } from "../../blocks/definitions.ts";
import { tintCss } from "../../settings/themes.ts";
import { shownTheme } from "../../theme.ts";

/** Theme tokens for a popup in its block's colors, so everything inside follows along. */
export function blockColorStyle(colors: BlockColors | undefined): CSSProperties | undefined {
  if (!colors) return undefined;
  const { dropdown } = shownTheme().blocks;
  const tint = (value: string) => tintCss(value, colors.primary, colors.tertiary);
  const background = tint(dropdown.background);
  const border = tint(dropdown.border);
  const text = dropdown.text;
  const faint = tint(dropdown.input);
  return {
    "--popover": background,
    "--popover-fg": text,
    "--fg": text,
    "--background": text,
    "--accent": tint(dropdown.highlight),
    "--accent-fg": text,
    "--muted-fg": `color-mix(in oklab, ${text} 75%, transparent)`,
    "--card": background,
    "--card-fg": text,
    "--secondary": faint,
    "--secondary-fg": text,
    "--muted": faint,
    "--input": faint,
    "--border": faint,
    "--ring": `color-mix(in oklab, ${text} 60%, transparent)`,
    "--primary": text,
    "--primary-fg": background,
    "--destructive": text,
    backgroundColor: background,
    color: text,
    boxShadow: `0 0 0 1px ${border}, 0 4px 12px rgb(0 0 0 / 0.25)`,
  };
}

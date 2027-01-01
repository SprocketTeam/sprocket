import { describe, expect, it } from "vite-plus/test";
import { readStored } from "../src/settings/schema.ts";
import {
  BLOCK_STYLES,
  EDITOR_THEMES,
  duplicateBlockStyle,
  duplicateEditorTheme,
  findBlockStyle,
  findEditorTheme,
  highContrastBlocks,
  highContrastThemes,
  isCustomBlockStyles,
  isCustomEditorThemes,
  shadesFor,
  themeCss,
  tintCss,
} from "../src/settings/themes.ts";

const dark = EDITOR_THEMES.find((t) => t.id === "dark")!;
const pastel = BLOCK_STYLES.find((s) => s.id === "pastel")!;

describe("themes", () => {
  it("accepts duplicated built-ins and rejects anything else", () => {
    const theme = duplicateEditorTheme(dark, "custom-a", "Mine");
    const style = duplicateBlockStyle(pastel, "custom-b", "Mine");
    expect(isCustomEditorThemes([theme])).toBe(true);
    expect(isCustomBlockStyles([style])).toBe(true);
    expect(isCustomEditorThemes([{ ...theme, colors: { background: "red" } }])).toBe(false);
    expect(isCustomEditorThemes([{ ...theme, id: "dark" }])).toBe(false);
    expect(isCustomEditorThemes([theme, theme])).toBe(false);
    expect(isCustomBlockStyles([{ ...style, dropdown: { text: "edge 20%" } }])).toBe(false);
    expect(isCustomBlockStyles([{ ...style, dropdown: { border: "edge 120%" } }])).toBe(false);
  });

  it("keeps valid custom themes in stored settings", () => {
    const theme = duplicateEditorTheme(dark, "custom-a", "Mine");
    const stored = readStored({
      values: { "appearance.customThemes": [theme], "appearance.darkTheme": "custom-a" },
    });
    expect(stored.values["appearance.customThemes"]).toEqual([theme]);
  });

  it("falls back to the built-in for a missing theme or one of the other kind", () => {
    expect(findEditorTheme("hc-light", "dark", []).id).toBe("dark");
    expect(findEditorTheme("gone", "light", []).id).toBe("light");
    expect(
      findBlockStyle(
        "auto",
        EDITOR_THEMES.find((t) => t.id === "hc-dark")!,
        [],
      ).id,
    ).toBe("dark");
  });

  it("makes any block style high contrast in both modes", () => {
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const ratio = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi! + 0.05) / (lo! + 0.05);
    };
    for (const style of BLOCK_STYLES)
      for (const kind of ["light", "dark"] as const) {
        const hc = highContrastBlocks(style, kind);
        expect(hc.base).toBe(kind === "dark" ? "dark" : "colorful");
        for (const c of Object.values(hc.categories)) {
          const fill = c.primary;
          expect(ratio(hc.text, fill)).toBeGreaterThanOrEqual(7);
          expect(ratio(c.tertiary, fill)).toBeGreaterThanOrEqual(4.5);
        }
        expect(ratio(hc.literal.text, hc.literal.fill)).toBeGreaterThanOrEqual(7);
      }
    const hcLight = EDITOR_THEMES.find((t) => t.id === "hc-light")!;
    expect(findBlockStyle("pastel", hcLight, []).text).toBe("#000000");
  });

  it("keeps text readable on any color an extension picks", () => {
    const light = (hex: string) =>
      [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
    const ratio = (a: string, b: string) => {
      const [lo, hi] = [light(a), light(b)].sort((x, y) => x - y);
      return (hi! + 0.05) / (lo! + 0.05);
    };
    const colors = ["#000000", "#ffffff", "#4c97ff", "#0ca678", "#ffbf00", "#1a1a40", "#808080"];
    for (const style of BLOCK_STYLES)
      for (const color of colors) {
        const text = style.text.slice(0, 7);
        const least = style.base === "dark" || text === "#000000" ? 4.5 : 2.5;
        expect(ratio(text, shadesFor(style, color).primary)).toBeGreaterThanOrEqual(least);
        for (const kind of ["light", "dark"] as const) {
          const hc = highContrastBlocks(style, kind);
          expect(ratio(hc.text, shadesFor(hc, color).primary)).toBeGreaterThanOrEqual(7);
        }
      }
  });

  it("pairs every theme with blocks drawn for its kind", () => {
    for (const theme of EDITOR_THEMES)
      expect(findBlockStyle("auto", theme, []).base).toBe(
        theme.kind === "dark" ? "dark" : "colorful",
      );
  });

  it("makes CSS for both modes and mixes tints", () => {
    const css = themeCss(
      { editor: EDITOR_THEMES[0]!, blocks: BLOCK_STYLES[0]! },
      { editor: dark, blocks: BLOCK_STYLES[2]! },
    );
    expect(css).toContain(":root:root.dark{");
    expect(css).toContain("--background:#0a0a0a");
    expect(tintCss("edge 20%", "#000", "#fff")).toBe("color-mix(in oklab, #fff 20%, #000)");
    expect(tintCss("#123456", "#000", "#fff")).toBe("#123456");
  });
});

describe("high contrast", () => {
  const theme = (id: string) => EDITOR_THEMES.find((t) => t.id === id)!;

  it("switches both modes to their high contrast themes and back", () => {
    const on = highContrastThemes({ light: theme("paper"), dark: theme("midnight") }, true);
    expect(on).toEqual({ "appearance.lightTheme": "hc-light", "appearance.darkTheme": "hc-dark" });
    const off = highContrastThemes({ light: theme("hc-light"), dark: theme("hc-dark") }, false);
    expect(off).toEqual({ "appearance.lightTheme": "light", "appearance.darkTheme": "dark" });
  });

  it("gives the dock and the loader solid edges", () => {
    const blocks = BLOCK_STYLES[0]!;
    const css = themeCss(
      { editor: theme("hc-light"), blocks },
      { editor: theme("dark"), blocks: BLOCK_STYLES[2]! },
      "#ff0000",
    );
    const [light, rest] = css.split(":root:root.dark{");
    const dark = rest!.split("}")[0];
    expect(light).toContain("--dock-mark-width:2px");
    expect(light).toContain("--strong-edge:var(--fg)");
    expect(dark).not.toContain("--dock-mark");
  });

  it("keeps a mode's theme that already matches", () => {
    const on = highContrastThemes({ light: theme("hc-light"), dark: theme("ember") }, true);
    expect(on).toEqual({ "appearance.lightTheme": "hc-light", "appearance.darkTheme": "hc-dark" });
    const off = highContrastThemes({ light: theme("paper"), dark: theme("hc-dark") }, false);
    expect(off).toEqual({ "appearance.lightTheme": "paper", "appearance.darkTheme": "dark" });
  });
});

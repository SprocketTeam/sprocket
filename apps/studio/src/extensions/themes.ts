import {
  BLOCK_COLOR_TOKENS,
  extensions,
  HEX_COLOR,
  UI_COLOR_TOKENS,
  type BlockColorToken,
  type ThemeContribution,
} from "@sprocket/lang";
import * as Blockly from "blockly/core";
import { useSyncExternalStore } from "react";
import { themeBlockStyles } from "../blocks/definitions.ts";
import { PALETTES, shadesOf, type BlockTheme } from "../blocks/palette.ts";
import { themes } from "../blocks/workspace.ts";
import { shownBlockBase } from "../prefs.ts";
import { EDITOR_THEMES, EDITOR_TOKENS, type EditorTheme } from "../settings/themes.ts";
import {
  getThemePreview,
  onBlockStylesChange,
  previewThemes,
  setTheme,
  subscribe as onThemeChange,
} from "../theme.ts";
import { record } from "./activity.ts";
import { onExtensionsChange } from "./installed.ts";
import { emit } from "../listeners.ts";

export interface ColorThemeChoice {
  extension: string;
  theme: string;
}

const KEY = "sprocket:color-theme";
const listeners = new Set<() => void>();

function load(): ColorThemeChoice | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return typeof value?.extension === "string" && typeof value?.theme === "string" ? value : null;
  } catch {
    return null;
  }
}

let choice = load();

function chosen(): ThemeContribution | undefined {
  if (!choice) return undefined;
  const extension = extensions().find((e) => e.id === choice!.extension);
  return extension?.contributes.themes?.find((t) => t.id === choice!.theme);
}

/** The extension theme to draw: a previewed theme covers the chosen one, even when it's built in. */
function shown(): ThemeContribution | undefined {
  const preview = getThemePreview();
  return preview?.editor ? preview.contributed : chosen();
}

export const previewContributedTheme = (theme: ThemeContribution) =>
  previewThemes({ editor: contributedEditorTheme(theme), contributed: theme });

export function selectColorTheme(next: ColorThemeChoice | null) {
  previewThemes(null);
  choice = next;
  if (next) localStorage.setItem(KEY, JSON.stringify(next));
  else localStorage.removeItem(KEY);
  const theme = chosen();
  if (next && theme) {
    setTheme(theme.base);
    record(next.extension, {
      action: `You picked its theme “${theme.label}”`,
      permission: "themes",
      outcome: "info",
    });
  }
  applyColorTheme();
  emit(listeners);
}

export const colorThemeKey = (c: ColorThemeChoice | null) => (c ? `${c.extension}:${c.theme}` : "");

export function useColorThemeChoice(): string {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => colorThemeKey(chosen() ? choice : null),
    () => "",
  );
}

export const colorThemeChoice = () => (chosen() ? choice : null);

export interface ContributedTheme {
  extension: string;
  extensionName: string;
  theme: ThemeContribution;
}

export const contributedThemes = (): ContributedTheme[] =>
  extensions().flatMap((e) =>
    (e.contributes.themes ?? []).map((theme) => ({
      extension: e.id,
      extensionName: e.name,
      theme,
    })),
  );

/** The extension theme drawn on a mode, if one is chosen. */
export function chosenColorTheme(kind: "light" | "dark"): ThemeContribution | undefined {
  const theme = chosen();
  return theme?.base === kind ? theme : undefined;
}

/** A built-in theme picked for a mode replaces an extension's theme drawn on it. */
export function leaveColorTheme(kind: "light" | "dark") {
  if (chosenColorTheme(kind)) selectColorTheme(null);
}

/** An extension theme as an editor theme, for swatches: its colors over the built-in of its kind. */
export function contributedEditorTheme(theme: ThemeContribution): EditorTheme {
  const base = EDITOR_THEMES.find((t) => t.id === theme.base)!;
  const ui = theme.ui ?? {};
  const colors = { ...base.colors };
  for (const token of EDITOR_TOKENS) {
    const value = ui[token as UiToken];
    if (value && HEX_COLOR.test(value)) colors[token] = value;
  }
  return { id: theme.id, label: theme.label, kind: theme.base, colors, blocks: base.blocks };
}

let appliedBlocks = "";

type UiToken = (typeof UI_COLOR_TOKENS)[number];

const mix = (from: string, to: string, percent: number) =>
  `color-mix(in oklab, var(--${from}), ${to} ${percent}%)`;

/**
 * What a theme leaves out, made from what it sets, so a theme with a few surface colors still
 * has menus, dialogs, Kbd and hover fills to match. Popovers rise lighter in dark and are the
 * whitest thing in light, as in the default themes.
 */
function derived(base: "light" | "dark"): Partial<Record<UiToken, string>> {
  const dark = base === "dark";
  return {
    "card-fg": "var(--fg)",
    popover: mix("card", "white", dark ? 4 : 70),
    "popover-fg": "var(--fg)",
    tooltip: mix("popover", "var(--fg)", dark ? 12 : 10),
    "tooltip-fg": "var(--fg)",
    muted: mix("card", "var(--fg)", dark ? 7 : 3),
    accent: mix("card", "var(--fg)", dark ? 10 : 5),
    "accent-fg": "var(--fg)",
    secondary: mix("card", "var(--fg)", dark ? 14 : 7),
    "secondary-fg": "var(--fg)",
    "muted-fg": mix("fg", "var(--background)", dark ? 30 : 45),
    input: "var(--border)",
    ring: "var(--primary)",
    "canvas-grid": mix("background", "var(--fg)", dark ? 14 : 12),
    "canvas-scrollbar": mix("background", "var(--fg)", dark ? 22 : 30),
  };
}

// The surfaces and text a fill is made from; once a theme sets one, the rest follow it.
const SOURCES: UiToken[] = ["background", "fg", "card"];

// Only the listed tokens are ever set: to colors checked again here, or to mixes of them.
export function applyColorTheme() {
  const root = document.documentElement;
  const theme = shown();
  const scheme = theme && root.classList.contains("dark") === (theme.base === "dark");
  const ui = scheme ? (theme.ui ?? {}) : {};
  const fill = scheme && SOURCES.some((t) => ui[t]) ? derived(theme.base) : {};
  if (!ui.fg) delete fill["muted-fg"];
  for (const token of UI_COLOR_TOKENS) {
    const value = ui[token];
    if (value && HEX_COLOR.test(value)) root.style.setProperty(`--${token}`, value);
    else if (fill[token]) root.style.setProperty(`--${token}`, fill[token]);
    else root.style.removeProperty(`--${token}`);
  }
  const blocks = theme?.blocks ?? {};
  for (const token of BLOCK_COLOR_TOKENS) {
    const value = blocks[token];
    for (const name of [`--block-${token}`, `--syntax-${token}`]) {
      if (value && HEX_COLOR.test(value)) root.style.setProperty(name, value);
      else root.style.removeProperty(name);
    }
  }
  const key = JSON.stringify(blocks);
  if (key !== appliedBlocks) {
    appliedBlocks = key;
    applyBlockColors(blocks);
  }
}

function applyBlockColors(colors: Partial<Record<BlockColorToken, string>>) {
  for (const [name, theme] of Object.entries(themes) as [BlockTheme, Blockly.Theme][]) {
    const styles = themeBlockStyles(name);
    for (const [category, color] of Object.entries(colors)) {
      const shades = shadesOf(name, color);
      const literal = PALETTES[name].literal.fill;
      styles[category] = {
        ...styles[category],
        colourPrimary: shades.primary,
        colourSecondary: shades.secondary,
        colourTertiary: shades.tertiary,
      };
      styles[`${category}_literal`] = {
        colourPrimary: literal,
        colourSecondary: literal,
        colourTertiary: shades.tertiary,
      };
      styles[`${category}_slot`] = {
        colourPrimary: shades.slot,
        colourSecondary: shades.slot,
        colourTertiary: shades.tertiary,
      };
    }
    for (const [style, value] of Object.entries(styles))
      theme.setBlockStyle(style, value as Blockly.Theme.BlockStyle);
  }
  // A canvas changing Blockly themes refreshes when it switches; refreshing it now too would
  // recolor every block twice.
  const shown = themes[shownBlockBase()];
  for (const workspace of Blockly.common.getAllWorkspaces())
    if (workspace instanceof Blockly.WorkspaceSvg && workspace.getTheme() === shown)
      workspace.refreshTheme();
}

/** Block styles fill the palettes in place; extension colors go back on top. */
onBlockStylesChange(() => {
  appliedBlocks = "";
  applyColorTheme();
});

export function watchColorThemes() {
  applyColorTheme();
  const stop = onExtensionsChange(() => {
    // Extension colors reset the block styles, so they're applied again.
    appliedBlocks = "";
    applyColorTheme();
    emit(listeners);
  });
  const stopThemes = onThemeChange(applyColorTheme);
  const observer = new MutationObserver(applyColorTheme);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => {
    stop();
    stopThemes();
    observer.disconnect();
  };
}

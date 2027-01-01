// Pure: theme data, checks and the CSS made from it. No DOM, no storage.

import { isRecord } from "../isRecord.ts";

export type ThemeKind = "light" | "dark";
export type BlockBase = "dark" | "colorful";

export const EDITOR_TOKENS = [
  "background",
  "card",
  "popover",
  "tooltip",
  "muted",
  "accent",
  "secondary",
  "fg",
  "muted-fg",
  "primary",
  "primary-fg",
  "border",
  "input",
  "ring",
  "destructive",
  "success",
  "success-fg",
  "warning",
  "info",
  "canvas-grid",
  "canvas-scrollbar",
] as const;

export type EditorToken = (typeof EDITOR_TOKENS)[number];
export type EditorColors = Record<EditorToken, string>;

export interface EditorTheme {
  id: string;
  label: string;
  kind: ThemeKind;
  colors: EditorColors;
  /** The block style that Auto picks with this theme. */
  blocks: string;
  /** Selected cards keep a full-strength outline. */
  highContrast?: boolean;
}

export const BLOCK_CATEGORIES = [
  "event",
  "control",
  "looks",
  "sound",
  "operator",
  "variable",
  "list",
  "function",
  "node",
  "extension",
  "comment",
] as const;

export type BlockCategory = (typeof BLOCK_CATEGORIES)[number];

export interface CategoryColors {
  primary: string;
  secondary: string;
  tertiary: string;
}

/** A hex color, or `edge N%`: the block's edge color mixed N% into its fill. */
export type Tint = string;

export interface DropdownStyle {
  background: Tint;
  border: Tint;
  highlight: Tint;
  text: string;
  input: Tint;
}

export const DROPDOWN_KEYS = ["background", "border", "highlight", "text", "input"] as const;

export interface BlockStyle {
  id: string;
  label: string;
  /** The Blockly theme it's drawn with: dark blocks have their own nesting and text rules. */
  base: BlockBase;
  categories: Record<BlockCategory, CategoryColors>;
  text: string;
  literal: { fill: string; text: string };
  /** An empty slot's fill; `edge` uses the category's edge color. */
  slot: string;
  dropdown: DropdownStyle;
  /** Made by highContrastBlocks; never stored. */
  highContrast?: boolean;
}

const HEX = /^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i;
const EDGE = /^edge (\d{1,3})%$/;
const CUSTOM_ID = /^custom-[a-z0-9-]{1,40}$/;

export const isHex = (v: unknown): v is string => typeof v === "string" && HEX.test(v);
export const isTint = (v: unknown): v is string =>
  isHex(v) || (typeof v === "string" && Number(EDGE.exec(v)?.[1] ?? 999) <= 100);
export const isThemeId = (v: unknown): v is string =>
  typeof v === "string" && (CUSTOM_ID.test(v) || /^[a-z][a-z0-9-]{0,40}$/.test(v));

/** CSS for a tint on a block with these colors. */
export function tintCss(tint: Tint, fill: string, edge: string) {
  const amount = EDGE.exec(tint)?.[1];
  if (amount === undefined) return tint;
  if (amount === "0") return fill;
  if (amount === "100") return edge;
  return `color-mix(in oklab, ${edge} ${amount}%, ${fill})`;
}

function mix(hex: string, toward: string, amount: number) {
  const parse = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [a, b] = [parse(hex), parse(toward)];
  return `#${a
    .map((c, i) =>
      Math.round(c + (b[i]! - c) * amount)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

// --- Editor themes -------------------------------------------------------------------------

const LIGHT: EditorColors = {
  background: "#fcfcfc",
  card: "#f5f5f5",
  popover: "#ffffff",
  tooltip: "#d9d9d9",
  muted: "#f0f0f0",
  accent: "#e9e9e9",
  secondary: "#e3e3e3",
  fg: "#0a0a0a",
  "muted-fg": "#636363",
  primary: "#171717",
  "primary-fg": "#fafafa",
  border: "#e4e4e4",
  input: "#d4d4d4",
  ring: "#a1a1a1",
  destructive: "#d8000e",
  success: "#007a55",
  "success-fg": "#fafafa",
  warning: "#bb4d00",
  info: "#0075ba",
  "canvas-grid": "#d1d1d1",
  "canvas-scrollbar": "#9e9e9e",
};

const DARK: EditorColors = {
  background: "#0a0a0a",
  card: "#121212",
  popover: "#181818",
  tooltip: "#353535",
  muted: "#1f1f1f",
  accent: "#262626",
  secondary: "#2e2e2e",
  fg: "#fafafa",
  "muted-fg": "#a1a1a1",
  primary: "#e5e5e5",
  "primary-fg": "#171717",
  border: "#ffffff1a",
  input: "#ffffff26",
  ring: "#737373",
  destructive: "#ff6467",
  success: "#00d492",
  "success-fg": "#002c22",
  warning: "#ffb900",
  info: "#00bcff",
  "canvas-grid": "#3a3a3a",
  "canvas-scrollbar": "#4c4c4c",
};

export const EDITOR_THEMES: EditorTheme[] = [
  { id: "light", label: "Light", kind: "light", colors: LIGHT, blocks: "colorful" },
  {
    id: "paper",
    label: "Paper",
    kind: "light",
    blocks: "pastel",
    colors: {
      background: "#fbf7ef",
      card: "#f3ecdf",
      popover: "#fffdf8",
      tooltip: "#e3d9c6",
      muted: "#efe7d8",
      accent: "#e9dfcc",
      secondary: "#e3d8c4",
      fg: "#2b2620",
      "muted-fg": "#6b5f50",
      primary: "#3b2f22",
      "primary-fg": "#fbf7ef",
      border: "#e4d9c4",
      input: "#d3c5a9",
      ring: "#b39d7a",
      destructive: "#b3261e",
      success: "#2f7d4f",
      "success-fg": "#fbf7ef",
      warning: "#9a5b00",
      info: "#2d6a9f",
      "canvas-grid": "#e0d4bd",
      "canvas-scrollbar": "#b8a78a",
    },
  },
  {
    id: "hc-light",
    highContrast: true,
    label: "High Contrast Light",
    kind: "light",
    blocks: "colorful",
    colors: {
      background: "#ffffff",
      card: "#ffffff",
      popover: "#ffffff",
      tooltip: "#e6e6e6",
      muted: "#f0f0f0",
      accent: "#dcdcdc",
      secondary: "#cfcfcf",
      fg: "#000000",
      "muted-fg": "#333333",
      primary: "#000000",
      "primary-fg": "#ffffff",
      border: "#0000008c",
      input: "#000000b3",
      ring: "#0f4a85",
      destructive: "#b5000b",
      success: "#006b45",
      "success-fg": "#ffffff",
      warning: "#8a3a00",
      info: "#0050a0",
      "canvas-grid": "#c4c4c4",
      "canvas-scrollbar": "#595959",
    },
  },
  { id: "dark", label: "Dark", kind: "dark", colors: DARK, blocks: "dark" },
  {
    id: "midnight",
    label: "Midnight",
    kind: "dark",
    blocks: "dark",
    colors: {
      background: "#0f141c",
      card: "#151b24",
      popover: "#1b2230",
      tooltip: "#2c3545",
      muted: "#1c2431",
      accent: "#222c3b",
      secondary: "#2a3547",
      fg: "#e6edf3",
      "muted-fg": "#8d9bb0",
      primary: "#dbe7ff",
      "primary-fg": "#0f141c",
      border: "#ffffff14",
      input: "#ffffff21",
      ring: "#4d6a94",
      destructive: "#ff7b72",
      success: "#3fb950",
      "success-fg": "#04260f",
      warning: "#d29922",
      info: "#58a6ff",
      "canvas-grid": "#233044",
      "canvas-scrollbar": "#3a4a62",
    },
  },
  {
    id: "ember",
    label: "Ember",
    kind: "dark",
    blocks: "dark",
    colors: {
      background: "#1c1714",
      card: "#221c18",
      popover: "#2a231e",
      tooltip: "#3d342d",
      muted: "#2b241f",
      accent: "#332a24",
      secondary: "#3a302a",
      fg: "#f2e8dc",
      "muted-fg": "#b3a493",
      primary: "#f2e0c9",
      "primary-fg": "#1c1714",
      border: "#ffffff14",
      input: "#ffffff21",
      ring: "#8a7562",
      destructive: "#ff7a6b",
      success: "#7fd18b",
      "success-fg": "#13261a",
      warning: "#f0b44c",
      info: "#7fb8e6",
      "canvas-grid": "#3a302a",
      "canvas-scrollbar": "#5a4c40",
    },
  },
  {
    id: "hc-dark",
    highContrast: true,
    label: "High Contrast Dark",
    kind: "dark",
    blocks: "dark",
    colors: {
      background: "#000000",
      card: "#000000",
      popover: "#0a0a0a",
      tooltip: "#262626",
      muted: "#141414",
      accent: "#2e2e2e",
      secondary: "#3a3a3a",
      fg: "#ffffff",
      "muted-fg": "#d4d4d4",
      primary: "#ffffff",
      "primary-fg": "#000000",
      border: "#ffffff8c",
      input: "#ffffffb3",
      ring: "#f38518",
      destructive: "#ff6b6b",
      success: "#3dffa8",
      "success-fg": "#000000",
      warning: "#ffd23f",
      info: "#4fc3ff",
      "canvas-grid": "#333333",
      "canvas-scrollbar": "#8a8a8a",
    },
  },
];

// --- Block styles --------------------------------------------------------------------------

const SCRATCH: Record<BlockCategory, string> = {
  event: "#ffbf00",
  control: "#ffab19",
  looks: "#9966ff",
  sound: "#cf63cf",
  operator: "#59c059",
  variable: "#ff8c1a",
  list: "#ff661a",
  function: "#ff6680",
  node: "#5cb1d6",
  extension: "#0fbd8c",
  comment: "#8a8f9e",
};

const COLORFUL_CATEGORIES: Record<BlockCategory, CategoryColors> = {
  event: { primary: "#ffbf00", secondary: "#e6ac00", tertiary: "#cc9900" },
  control: { primary: "#ffab19", secondary: "#ec9c13", tertiary: "#cf8b17" },
  looks: { primary: "#9966ff", secondary: "#855cd6", tertiary: "#774dcb" },
  sound: { primary: "#cf63cf", secondary: "#c94fc9", tertiary: "#bd42bd" },
  operator: { primary: "#59c059", secondary: "#46b946", tertiary: "#389438" },
  variable: { primary: "#ff8c1a", secondary: "#ff8000", tertiary: "#db6e00" },
  list: { primary: "#ff661a", secondary: "#ff5500", tertiary: "#e64d00" },
  function: { primary: "#ff6680", secondary: "#ff4d6a", tertiary: "#ff3355" },
  node: { primary: "#5cb1d6", secondary: "#47a8d1", tertiary: "#2e8eb8" },
  extension: { primary: "#0fbd8c", secondary: "#0da57a", tertiary: "#0b8e69" },
  comment: { primary: "#8a8f9e", secondary: "#7a7f8e", tertiary: "#696e7c" },
};

const DARK_FILL: Record<BlockCategory, string> = {
  event: "#332600",
  control: "#332205",
  looks: "#1e1433",
  sound: "#291429",
  operator: "#112611",
  variable: "#331c05",
  list: "#331405",
  function: "#331419",
  node: "#0f2633",
  extension: "#05261c",
  comment: "#262626",
};

const categories = (make: (c: BlockCategory) => CategoryColors) =>
  Object.fromEntries(BLOCK_CATEGORIES.map((c) => [c, make(c)])) as Record<
    BlockCategory,
    CategoryColors
  >;

export const BLOCK_STYLES: BlockStyle[] = [
  {
    id: "colorful",
    label: "Colorful",
    base: "colorful",
    categories: COLORFUL_CATEGORIES,
    text: "#ffffff",
    literal: { fill: "#ffffff", text: "#575e75" },
    slot: "edge",
    dropdown: {
      background: "edge 0%",
      border: "edge 100%",
      highlight: "edge 100%",
      text: "#ffffff",
      input: "#ffffff38",
    },
  },
  {
    id: "pastel",
    label: "Pastel",
    base: "colorful",
    categories: categories((c) => {
      const primary = mix(SCRATCH[c], "#ffffff", 0.42);
      return {
        primary,
        secondary: mix(primary, "#000000", 0.06),
        tertiary: mix(SCRATCH[c], "#000000", 0.12),
      };
    }),
    text: "#000000",
    literal: { fill: "#ffffff", text: "#000000" },
    slot: "edge",
    dropdown: {
      background: "edge 0%",
      border: "edge 100%",
      highlight: "edge 40%",
      text: "#000000",
      input: "#0000001a",
    },
  },
  {
    id: "dark",
    label: "Dark",
    base: "dark",
    categories: categories((c) => ({
      primary: DARK_FILL[c],
      secondary: "#4c4c4c",
      tertiary: SCRATCH[c],
    })),
    text: "#ffffffd9",
    literal: { fill: "#4c4c4c", text: "#e5e5e5" },
    slot: "#2a2a2a",
    // Quiet: the block's bright edge color only tints the outline and the highlighted row.
    dropdown: {
      background: "edge 6%",
      border: "edge 28%",
      highlight: "edge 20%",
      text: "#e5e5e5",
      input: "#ffffff12",
    },
  },
];

// --- Custom themes and checks --------------------------------------------------------------

/** A custom theme stores only what it sets; the rest comes from the built-in of its kind. */
export interface CustomEditorTheme {
  id: string;
  label: string;
  kind: ThemeKind;
  colors: Partial<EditorColors>;
  blocks?: string;
}

export interface CustomBlockStyle {
  id: string;
  label: string;
  base: BlockBase;
  categories: Partial<Record<BlockCategory, Partial<CategoryColors>>>;
  text?: string;
  literal?: Partial<BlockStyle["literal"]>;
  slot?: string;
  dropdown?: Partial<DropdownStyle>;
}

const isLabel = (v: unknown): v is string =>
  typeof v === "string" && v.trim().length > 0 && v.length <= 60;

const onlyKeys = (v: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(v).every((k) => keys.includes(k));

function isColorMap(
  v: unknown,
  keys: readonly string[],
  check = isHex,
): v is Record<string, string> {
  return isRecord(v) && onlyKeys(v, keys) && Object.values(v).every(check);
}

const MAX_CUSTOM = 50;

function uniqueIds(list: { id: string }[]) {
  return new Set(list.map((t) => t.id)).size === list.length;
}

export function isCustomEditorThemes(v: unknown): v is CustomEditorTheme[] {
  return (
    Array.isArray(v) &&
    v.length <= MAX_CUSTOM &&
    v.every(
      (t) =>
        isRecord(t) &&
        onlyKeys(t, ["id", "label", "kind", "colors", "blocks"]) &&
        typeof t.id === "string" &&
        CUSTOM_ID.test(t.id) &&
        isLabel(t.label) &&
        (t.kind === "light" || t.kind === "dark") &&
        isColorMap(t.colors, EDITOR_TOKENS) &&
        (t.blocks === undefined || isThemeId(t.blocks)),
    ) &&
    uniqueIds(v as CustomEditorTheme[])
  );
}

const CATEGORY_KEYS = ["primary", "secondary", "tertiary"] as const;

// Text sits on the menu, so it can't be a mix of the block's colors.
const isDropdown = (v: unknown) =>
  isColorMap(v, DROPDOWN_KEYS, isTint) && (v.text === undefined || isHex(v.text));

export function isCustomBlockStyles(v: unknown): v is CustomBlockStyle[] {
  return (
    Array.isArray(v) &&
    v.length <= MAX_CUSTOM &&
    v.every(
      (s) =>
        isRecord(s) &&
        onlyKeys(s, ["id", "label", "base", "categories", "text", "literal", "slot", "dropdown"]) &&
        typeof s.id === "string" &&
        CUSTOM_ID.test(s.id) &&
        isLabel(s.label) &&
        (s.base === "dark" || s.base === "colorful") &&
        isRecord(s.categories) &&
        onlyKeys(s.categories, BLOCK_CATEGORIES) &&
        Object.values(s.categories).every((c) => isColorMap(c, CATEGORY_KEYS)) &&
        (s.text === undefined || isHex(s.text)) &&
        (s.literal === undefined || isColorMap(s.literal, ["fill", "text"])) &&
        (s.slot === undefined || isHex(s.slot) || s.slot === "edge") &&
        (s.dropdown === undefined || isDropdown(s.dropdown)),
    ) &&
    uniqueIds(v as CustomBlockStyle[])
  );
}

// --- Resolving ------------------------------------------------------------------------------

const fallbackEditor = (kind: ThemeKind) => EDITOR_THEMES.find((t) => t.id === kind)!;
const fallbackBlocks = (base: BlockBase) => BLOCK_STYLES.find((s) => s.id === base)!;

export function completeEditorTheme(custom: CustomEditorTheme): EditorTheme {
  const base = fallbackEditor(custom.kind);
  return {
    id: custom.id,
    label: custom.label,
    kind: custom.kind,
    colors: { ...base.colors, ...custom.colors },
    blocks: custom.blocks ?? base.blocks,
  };
}

export function completeBlockStyle(custom: CustomBlockStyle): BlockStyle {
  const base = fallbackBlocks(custom.base);
  return {
    id: custom.id,
    label: custom.label,
    base: custom.base,
    categories: categories((c) => ({ ...base.categories[c], ...custom.categories[c] })),
    text: custom.text ?? base.text,
    literal: { ...base.literal, ...custom.literal },
    slot: custom.slot ?? base.slot,
    dropdown: { ...base.dropdown, ...custom.dropdown },
  };
}

export function allEditorThemes(custom: readonly CustomEditorTheme[]): EditorTheme[] {
  return [...EDITOR_THEMES, ...custom.map(completeEditorTheme)];
}

export function allBlockStyles(custom: readonly CustomBlockStyle[]): BlockStyle[] {
  return [...BLOCK_STYLES, ...custom.map(completeBlockStyle)];
}

/** The theme for a mode, falling back to the built-in when the id is gone or of the other kind. */
export function findEditorTheme(
  id: string,
  kind: ThemeKind,
  custom: readonly CustomEditorTheme[],
): EditorTheme {
  const theme = allEditorThemes(custom).find((t) => t.id === id);
  return theme?.kind === kind ? theme : fallbackEditor(kind);
}

/** `auto` (or a missing style) picks the editor theme's own. */
export function findBlockStyle(
  id: string,
  editor: EditorTheme,
  custom: readonly CustomBlockStyle[],
): BlockStyle {
  const all = allBlockStyles(custom);
  const auto = () =>
    all.find((s) => s.id === editor.blocks) ??
    fallbackBlocks(editor.kind === "dark" ? "dark" : "colorful");
  const style = id === "auto" ? auto() : (all.find((s) => s.id === id) ?? auto());
  return editor.highContrast ? highContrastBlocks(style, editor.kind) : style;
}

const hex6 = (hex: string) =>
  hex.length === 4 ? `#${[1, 2, 3].map((i) => hex[i]!.repeat(2)).join("")}` : hex.slice(0, 7);

const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

// The least mix toward `toward` (in 5% steps, from `from`) that reaches the ratio against `against`.
function reach(color: string, toward: string, against: string, ratio: number, from = 0) {
  for (let amount = from; amount < 1; amount += 0.05) {
    const next = mix(color, toward, amount);
    if (contrast(next, against) >= ratio) return next;
  }
  return toward;
}

function highContrastShades(hue: string, light: boolean): CategoryColors {
  if (!light)
    return {
      primary: "#000000",
      secondary: "#333333",
      tertiary: reach(hue, "#ffffff", "#000000", 7),
    };
  const primary = reach(hue, "#ffffff", "#000000", 7, 0.35);
  return {
    primary,
    secondary: mix(primary, "#ffffff", 0.5),
    tertiary: reach(hue, "#000000", primary, 4.5),
  };
}

// White on the built-in yellow and orange is about 2:1, so asking for more would dull most colors.
const LEAST_CONTRAST = 2.5;

/** An extension's or theme's own color as a block's colors, so the style's text always reads on it. */
export function shadesFor(style: Pick<BlockStyle, "base" | "text" | "highContrast">, hue: string) {
  const dark = style.base === "dark";
  if (style.highContrast) return highContrastShades(hue, !dark);
  const text = hex6(style.text);
  const away = luminance(text) > 0.18 ? "#000000" : "#ffffff";
  const fill = dark ? mix(hue, "#000000", 0.8) : hue;
  const primary = reach(fill, away, text, dark || away === "#ffffff" ? 4.5 : LEAST_CONTRAST);
  return dark
    ? { primary, secondary: "#4c4c4c", tertiary: hue }
    : {
        primary,
        secondary: mix(primary, "#000000", 0.1),
        tertiary: mix(primary, "#000000", 0.2),
      };
}

/**
 * Any block style made high contrast (WCAG AAA): text at 7:1 on every fill, and edges that
 * stand out from both the fill and the canvas. Light keeps the hue as a pale fill with a dark
 * edge; dark is black with a bright edge.
 */
export function highContrastBlocks(style: BlockStyle, kind: ThemeKind): BlockStyle {
  const light = kind === "light";
  return {
    ...style,
    highContrast: true,
    base: light ? "colorful" : "dark",
    categories: categories((c) => highContrastShades(hex6(categoryColor(style, c)), light)),
    text: light ? "#000000" : "#ffffff",
    literal: light ? { fill: "#ffffff", text: "#000000" } : { fill: "#000000", text: "#ffffff" },
    slot: light ? "edge" : "#1a1a1a",
    dropdown: light
      ? {
          background: "#ffffff",
          border: "edge 100%",
          highlight: "edge 0%",
          text: "#000000",
          input: "#00000026",
        }
      : {
          background: "#000000",
          border: "edge 100%",
          highlight: "edge 20%",
          text: "#ffffff",
          input: "#ffffff26",
        },
  };
}

/** A copy that stores every color, so editing it later doesn't depend on the source. */
export function duplicateEditorTheme(
  source: EditorTheme,
  id: string,
  label: string,
): CustomEditorTheme {
  return {
    id,
    label,
    kind: source.kind,
    colors: { ...source.colors },
    blocks: source.blocks,
  };
}

export function duplicateBlockStyle(
  source: BlockStyle,
  id: string,
  label: string,
): CustomBlockStyle {
  return {
    id,
    label,
    base: source.base,
    categories: categories((c) => ({ ...source.categories[c] })),
    text: source.text,
    literal: { ...source.literal },
    slot: source.slot,
    dropdown: { ...source.dropdown },
  };
}

export function newCustomId(taken: readonly { id: string }[], now = Date.now()) {
  let n = now;
  while (taken.some((t) => t.id === `custom-${n.toString(36)}`)) n++;
  return `custom-${n.toString(36)}`;
}

export function copyLabel(label: string, taken: readonly { label: string }[]) {
  const names = new Set(taken.map((t) => t.label.toLowerCase()));
  for (let i = 1; ; i++) {
    const name = i === 1 ? `${label} Copy` : `${label} Copy ${i}`;
    if (!names.has(name.toLowerCase())) return name.slice(0, 60);
  }
}

// --- Accent colors --------------------------------------------------------------------------

export const ACCENTS = [
  { id: "multicolor", label: "Multicolor" },
  { id: "blue", label: "Blue", light: "#2563eb", dark: "#3b82f6" },
  { id: "purple", label: "Purple", light: "#7c3aed", dark: "#8b5cf6" },
  { id: "pink", label: "Pink", light: "#db2777", dark: "#ec4899" },
  { id: "red", label: "Red", light: "#dc2626", dark: "#ef4444" },
  { id: "orange", label: "Orange", light: "#ea580c", dark: "#f97316" },
  { id: "yellow", label: "Yellow", light: "#ca8a04", dark: "#eab308" },
  { id: "green", label: "Green", light: "#16a34a", dark: "#22c55e" },
] as const;

export type AccentId = (typeof ACCENTS)[number]["id"];
export const ACCENT_IDS = ACCENTS.map((a) => a.id);

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** White or near-black, whichever reads better on the color. */
export function readableOn(hex: string) {
  const l = luminance(hex);
  return (l + 0.05) / 0.05 > 1.05 / (l + 0.05) ? "#171717" : "#ffffff";
}

/** Text on an accent: white, except on Yellow, the one too light for it. */
export const onAccent = (id: string) => (id === "yellow" ? "#171717" : "#ffffff");

/** The accent's color in a mode, or undefined for Multicolor (the theme's own). */
export function accentColor(id: string, kind: ThemeKind): string | undefined {
  const accent = ACCENTS.find((a) => a.id === id);
  return accent && "light" in accent ? accent[kind] : undefined;
}

// --- CSS ------------------------------------------------------------------------------------

/** What a block shows as its category's color outside the canvas: its fill, or a dark block's edge. */
export const categoryColor = (style: BlockStyle, c: BlockCategory) =>
  style.base === "dark" ? style.categories[c].tertiary : style.categories[c].primary;

// High Contrast themes keep their own primary and ring, so they stay legible.
function declarations(editor: EditorTheme, blocks: BlockStyle, accent: string) {
  const color = editor.highContrast ? undefined : accentColor(accent, editor.kind);
  const colors: EditorColors = color
    ? { ...editor.colors, primary: color, "primary-fg": onAccent(accent), ring: color }
    : editor.colors;
  const lines = EDITOR_TOKENS.map((t) => `--${t}:${colors[t]}`);
  for (const c of BLOCK_CATEGORIES) lines.push(`--block-${c}:${categoryColor(blocks, c)}`);
  lines.push(
    `--sp-block-text:${blocks.text}`,
    `--sp-literal-fill:${blocks.literal.fill}`,
    `--sp-literal-text:${blocks.literal.text}`,
  );
  // Default tints (an extension's icon) follow the accent; Multicolor keeps the theme's own.
  const tint = color ?? hex6(categoryColor(blocks, "extension"));
  lines.push(`--tint:${tint}`, `--tint-fg:${color ? onAccent(accent) : readableOn(tint)}`);
  lines.push(`--select-strength:${editor.highContrast ? "100%" : "45%"}`);
  if (editor.highContrast) lines.push("--sp-block-stroke:2px", "--popup-edge:var(--fg)");
  // Solid edges on the dock and the boot progress bar.
  if (editor.highContrast)
    lines.push(
      "--dock-edge:var(--fg)",
      "--dock-mark:var(--fg)",
      "--dock-mark-idle:var(--fg)",
      "--dock-mark-width:2px",
      "--strong-edge:var(--fg)",
      "--dock-active-bg:var(--fg)",
      "--dock-active-fg:var(--background)",
    );
  // A soft outline on blocks; High Contrast keeps a bright blue that shows on every fill.
  lines.push(
    `--sp-block-focus:${editor.highContrast ? (editor.kind === "dark" ? "#3d9bff" : "#0a6cff") : "color-mix(in oklab, var(--primary) 55%, transparent)"}`,
  );
  if (editor.kind === "dark") lines.push("color-scheme:dark");
  return lines.join(";");
}

/**
 * Both modes at once, so switching the `dark` class needs nothing else. Doubled `:root` wins
 * over the stylesheet's `:root` and `.dark` without `!important`.
 */
// Both modes switch, so following the system keeps it on or off.
export function highContrastThemes(
  chosen: { light: EditorTheme; dark: EditorTheme },
  on: boolean,
): { "appearance.lightTheme": string; "appearance.darkTheme": string } {
  const pick = (kind: ThemeKind) =>
    !!chosen[kind].highContrast === on ? chosen[kind].id : on ? `hc-${kind}` : kind;
  return { "appearance.lightTheme": pick("light"), "appearance.darkTheme": pick("dark") };
}

export function themeCss(
  light: { editor: EditorTheme; blocks: BlockStyle },
  dark: { editor: EditorTheme; blocks: BlockStyle },
  accent = "multicolor",
) {
  const l = declarations(light.editor, light.blocks, accent);
  const d = declarations(dark.editor, dark.blocks, accent);
  // theme-light and theme-dark hold one part of the studio in a mode.
  return `:root:root:not(.dark){${l}}:root:root.dark{${d}}.theme-light.theme-light{${l};color-scheme:light}.theme-dark.theme-dark{${d};color-scheme:dark}`;
}

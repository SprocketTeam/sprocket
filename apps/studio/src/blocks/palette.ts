import { shadesFor, type BlockStyle } from "../settings/themes.ts";

export type Category =
  | "event"
  | "control"
  | "looks"
  | "sound"
  | "operator"
  | "variable"
  | "list"
  | "function"
  | "node"
  | "extension"
  | "comment";

const SCRATCH: Record<Category, { primary: string; secondary: string; tertiary: string }> = {
  event: { primary: "#FFBF00", secondary: "#E6AC00", tertiary: "#CC9900" },
  control: { primary: "#FFAB19", secondary: "#EC9C13", tertiary: "#CF8B17" },
  looks: { primary: "#9966FF", secondary: "#855CD6", tertiary: "#774DCB" },
  sound: { primary: "#CF63CF", secondary: "#C94FC9", tertiary: "#BD42BD" },
  operator: { primary: "#59C059", secondary: "#46B946", tertiary: "#389438" },
  variable: { primary: "#FF8C1A", secondary: "#FF8000", tertiary: "#DB6E00" },
  list: { primary: "#FF661A", secondary: "#FF5500", tertiary: "#E64D00" },
  function: { primary: "#FF6680", secondary: "#FF4D6A", tertiary: "#FF3355" },
  node: { primary: "#5CB1D6", secondary: "#47A8D1", tertiary: "#2E8EB8" },
  extension: { primary: "#0FBD8C", secondary: "#0DA57A", tertiary: "#0B8E69" },
  comment: { primary: "#8A8F9E", secondary: "#7A7F8E", tertiary: "#696E7C" },
};

const DARK_FILL: Record<Category, string> = {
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

export type BlockTheme = "dark" | "colorful";

export interface BlockPalette {
  categories: Record<Category, { primary: string; secondary: string; tertiary: string }>;
  literal: { fill: string; text: string };
  slot: (category: Category) => string;
  /** The style's text and base, which an extension's own color has to work with. */
  style: Pick<BlockStyle, "base" | "text" | "highContrast">;
  workspace: string;
}

export const PALETTES: Record<BlockTheme, BlockPalette> = {
  colorful: {
    categories: SCRATCH,
    literal: { fill: "#FFFFFF", text: "#575E75" },
    slot: (c) => SCRATCH[c].tertiary,
    style: { base: "colorful", text: "#ffffff" },
    workspace: "#1e1e1e",
  },
  dark: {
    categories: Object.fromEntries(
      Object.entries(SCRATCH).map(([name, c]) => [
        name,
        { primary: DARK_FILL[name as Category], secondary: "#4c4c4c", tertiary: c.primary },
      ]),
    ) as BlockPalette["categories"],
    literal: { fill: "#4c4c4c", text: "#e5e5e5" },
    slot: () => "#2a2a2a",
    style: { base: "dark", text: "#ffffff" },
    workspace: "#1e1e1e",
  },
};

function mix(hex: string, toward: number, amount: number) {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `#${channels
    .map((c) =>
      Math.round(c + (toward - c) * amount)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

export function shadesOf(theme: BlockTheme, color: string) {
  const hex = /^#[0-9a-f]{6}$/i.test(color) ? color : SCRATCH.extension.primary;
  const { style } = PALETTES[theme];
  const shades = shadesFor(style, hex);
  const dark = style.highContrast ? "#1a1a1a" : "#2a2a2a";
  return { ...shades, slot: theme === "dark" ? dark : shades.tertiary };
}

export const CATEGORY_NAMES = Object.keys(SCRATCH) as Category[];

const BUILTIN_CATEGORY: Record<string, Category> = {
  print: "looks",
  wait: "control",
  nextFrame: "control",
  clock: "control",
  indexOf: "list",
  joinItems: "list",
  splitText: "operator",
  upperCase: "operator",
  lowerCase: "operator",
  trimText: "operator",
  sliceText: "operator",
  replaceText: "operator",
  toText: "operator",
  toNumber: "operator",
  toBoolean: "operator",
  round: "operator",
  floor: "operator",
  mathAbs: "operator",
  mathMin: "operator",
  mathMax: "operator",
  mathSqrt: "operator",
  mathSin: "operator",
  mathCos: "operator",
  random: "operator",
  keyDown: "event",
  keyPressTime: "event",
  screenWidth: "event",
  screenHeight: "event",
  hideCursor: "event",
  showCursor: "event",
  setCursor: "event",
  setCursorImage: "event",
  copyText: "event",
  confirm: "event",
  ask: "event",
  linkValue: "variable",
  hasUrlParam: "variable",
  urlParamNames: "variable",
  setUrlParam: "variable",
  deleteUrlParam: "variable",
  projectLink: "variable",
  linkWith: "variable",
  sceneName: "control",
  subsceneNumber: "control",
  subsceneCount: "control",
  subsceneName: "control",
  pauseGame: "control",
  resumeGame: "control",
  gamePaused: "control",
  hitStop: "control",
  soundTime: "sound",
  stopAllSounds: "sound",
  setVolume: "sound",
  changeVolume: "sound",
  volumeOf: "sound",
  muteBus: "sound",
  unmuteBus: "sound",
  busMuted: "sound",
  widthOf: "node",
  heightOf: "node",
  length: "list",
  push: "list",
  removeAt: "list",
  contains: "list",
  storageGet: "variable",
  storagePut: "variable",
  storageDelete: "variable",
  storageHas: "variable",
  storageKeys: "variable",
};

export function callCategory(name: string): Category {
  return BUILTIN_CATEGORY[name] ?? "function";
}

export function paletteCss(): string {
  const blocks = CATEGORY_NAMES.map((name) => `--block-${name}: ${SCRATCH[name].primary};`);
  // Scratch's colors are made for dark text views; on white they're darkened to stay readable.
  const syntax = (shade: (hex: string) => string) =>
    CATEGORY_NAMES.map((name) => `--syntax-${name}: ${shade(SCRATCH[name].primary)};`).join(" ");
  return `:root { ${blocks.join(" ")} --block-literal: #ffffff; ${syntax((hex) => mix(hex, 0, 0.4))} --syntax-literal: var(--fg); }
.dark { ${syntax((hex) => hex)} }`;
}

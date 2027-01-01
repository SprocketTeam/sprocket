import { parseCssColor } from "@sprocket/ui/lib/css-color";
import { settingsOf, type Project, type PropSpec } from "./model.ts";

// What an exported project says about itself (ADR 0068). They're kept in `project.settings` only
// once someone sets them, so projects from before them don't change.

export const APP_VERSION = /^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/;

export const APP_DETAILS: PropSpec[] = [
  {
    name: "appName",
    kind: "text",
    default: "",
    section: "App details",
    doc: "The name people see. Empty uses the project's name.",
  },
  {
    name: "description",
    kind: "text",
    default: "",
    multiline: true,
    section: "App details",
    doc: "What it is, in a sentence or two, for search engines, link previews, and installers.",
  },
  {
    name: "author",
    kind: "text",
    default: "",
    section: "App details",
    doc: "Who made it.",
  },
  {
    name: "version",
    kind: "text",
    default: "1.0.0",
    section: "App details",
    doc: "Three numbers, like 1.0.0. Raise it with each release.",
  },
  {
    name: "icon",
    kind: "text",
    default: "",
    image: true,
    assetsOnly: true,
    section: "App details",
    doc: "A square image from Assets, best at 512 × 512 or bigger.",
  },
  {
    name: "backgroundColor",
    kind: "color",
    default: "",
    placeholder: "#ffffff",
    section: "App window",
    doc: "The color around the game or page, and behind the loading screen.",
  },
  {
    name: "themeColor",
    kind: "color",
    default: "",
    section: "App window",
    doc: "The color of the browser's bar on phones and of an installed app's title bar.",
  },
  {
    name: "orientation",
    kind: "choice",
    default: "any",
    options: ["any", "landscape", "portrait"],
    section: "App window",
    doc: "How a phone holds it when it's installed or full screen.",
  },
  {
    name: "fullscreen",
    kind: "choice",
    default: "off",
    options: ["off", "button", "start"],
    section: "App window",
    doc: "button: shows a full screen button. start: goes full screen at the first click or key. A desktop app opens full screen.",
  },
  {
    name: "loadingScreen",
    kind: "boolean",
    default: false,
    section: "App window",
    doc: "Shows the icon and name until it's ready.",
  },
];

/** Only for some platforms, so the Export dialog asks for them and the Inspector doesn't. */
export const EXPORT_DETAILS: PropSpec[] = [
  {
    name: "sharePicture",
    kind: "text",
    default: "",
    image: true,
    assetsOnly: true,
    doc: "The picture in link previews, best at 1200 × 630.",
  },
  {
    name: "identifier",
    kind: "text",
    default: "",
    doc: "Names the app to phones and computers, like com.name.game. Don't change it after you release the app.",
  },
];

export const ALL_DETAILS = [...APP_DETAILS, ...EXPORT_DETAILS];

export interface AppDetails {
  name: string;
  description: string;
  author: string;
  version: string;
  /** `asset:<id>`, or empty. */
  icon: string;
  sharePicture: string;
  /** As #rrggbb, or empty when it isn't set. */
  background: string;
  themeColor: string;
  orientation: "any" | "landscape" | "portrait";
  fullscreen: "off" | "button" | "start";
  loadingScreen: boolean;
  identifier: string;
}

const oneLine = (value: unknown) =>
  (typeof value === "string" ? value : "").replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " ").trim();

function hex(value: unknown): string {
  const color = typeof value === "string" && value ? parseCssColor(value, false) : null;
  if (!color || color.a === 0) return "";
  // Manifests and windows don't take see-through colors, so it's mixed with the white behind it.
  const part = (n: number) =>
    Math.round(n * color.a + 255 * (1 - color.a))
      .toString(16)
      .padStart(2, "0");
  return `#${part(color.r)}${part(color.g)}${part(color.b)}`;
}

/** The project's details, cleaned: anyone can type them, and a file can hold anything. */
export function appDetails(project: Pick<Project, "name" | "settings">): AppDetails {
  const own = settingsOf(ALL_DETAILS, project.settings);
  const pick = <T extends string>(name: string, options: readonly T[]) =>
    options.find((o) => o === own[name]) ?? options[0]!;
  return {
    name: oneLine(own.appName) || oneLine(project.name) || "Sprocket project",
    description: oneLine(own.description),
    author: oneLine(own.author),
    version: oneLine(own.version),
    icon: oneLine(own.icon),
    sharePicture: oneLine(own.sharePicture),
    background: hex(own.backgroundColor),
    themeColor: hex(own.themeColor),
    orientation: pick("orientation", ["any", "landscape", "portrait"]),
    fullscreen: pick("fullscreen", ["off", "button", "start"]),
    loadingScreen: own.loadingScreen === true,
    identifier: oneLine(own.identifier),
  };
}

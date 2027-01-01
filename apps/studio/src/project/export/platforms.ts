import type { ExportChoices } from "../model.ts";

// Light on purpose: the dialog shows these before the exporters load.

export const PLATFORM_IDS = ["html", "website", "itch", "app", "void"] as const;
export type PlatformId = (typeof PLATFORM_IDS)[number];

export interface Platform {
  id: PlatformId;
  name: string;
  /** What comes out of it. */
  result: string;
  extension: "html" | "zip";
  /** Added to the zip's name, so two exports don't replace each other. */
  suffix: string;
}

export const PLATFORMS: Platform[] = [
  { id: "html", name: "Web Page", result: "One HTML file", extension: "html", suffix: "" },
  {
    id: "website",
    name: "Website",
    result: "Files for any web host",
    extension: "zip",
    suffix: "website",
  },
  { id: "itch", name: "itch.io", result: "A game to upload", extension: "zip", suffix: "itch" },
  {
    id: "app",
    name: "Desktop and Phone App",
    result: "A Tauri project to build",
    extension: "zip",
    suffix: "app",
  },
  {
    id: "void",
    name: "Void App",
    result: "A Vite+ project with a server",
    extension: "zip",
    suffix: "void",
  },
];

export const platformOf = (id: PlatformId) => PLATFORMS.find((p) => p.id === id)!;

/** The project's saved choices, which a file can hold anything in. */
export function readChoices(saved: ExportChoices | undefined) {
  return {
    platform: PLATFORM_IDS.find((id) => id === saved?.platform) ?? "html",
    installable: saved?.installable === true,
    packed: saved?.packed === true,
    address: typeof saved?.address === "string" ? saved.address : "",
  };
}

export type Choices = ReturnType<typeof readChoices>;

/** Where people can sign in: a page in a frame, a file, or an app window can't. */
export const signInWorks = (platform: PlatformId) =>
  platform === "html" || platform === "website" || platform === "void";

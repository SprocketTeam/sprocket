import { gzipSync } from "fflate";
import {
  LOADING_ID,
  PLAYER_DATA_ID,
  type ExportedApp,
  type ExportedAssets,
} from "../../player/data.ts";
import type { AppDetails } from "../appDetails.ts";
import type { IconPaths } from "../icons.ts";
import type { Project } from "../model.ts";
import { textOn } from "./icons.ts";
import { escapeHtml, safeJson, safeScript, safeStyle } from "./text.ts";

export interface Player {
  js: string;
  css: string;
}

export interface PageOptions {
  project: Project;
  details: AppDetails;
  /** Each asset's address: a data URL, or a path beside the page. */
  assets: ExportedAssets;
  /** The outlines of the icons it uses. */
  icons?: IconPaths;
  /** The workspace it's from, which keeps its saved data apart from other exports'. */
  storage: string;
  /** The player inside the page, or the paths to it. */
  player: { inline: Player } | { js: string; css: string };
  packed?: boolean;
  /** The icon on the loading screen. */
  loadingIcon?: string;
  /** Lines for <head>, already escaped. */
  head?: string[];
  serviceWorker?: string;
  /** Lets people sign in to it (ADR 0065). */
  app?: ExportedApp;
}

/** What others may see of the project: not the id that finds its owner's cloud data, or how it's exported. */
export function exportedProject(project: Project): Project {
  const {
    id: _,
    signIn: __,
    extensionSources: ___,
    export: ____,
    studio: _____,
    ...rest
  } = project;
  return rest;
}

const meta = (name: string, content: string, key = "name") =>
  content ? [`<meta ${key}="${name}" content="${escapeHtml(content)}">`] : [];

/** Tags that say what the page is. Nothing is added for details that aren't set. */
export function detailTags(details: AppDetails, picture = ""): string[] {
  const described = details.description || picture;
  return [
    ...meta("description", details.description),
    ...meta("author", details.author),
    ...meta("theme-color", details.themeColor),
    ...(described
      ? [
          ...meta("og:type", "website", "property"),
          ...meta("og:title", details.name, "property"),
          ...meta("og:description", details.description, "property"),
          ...meta("og:image", picture, "property"),
          ...meta("twitter:card", picture ? "summary_large_image" : "summary"),
        ]
      : []),
  ];
}

function loadingScreen(details: AppDetails, icon?: string) {
  if (!details.loadingScreen) return "";
  const back = details.background || "#ffffff";
  return `<div id="${LOADING_ID}" style="position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:${back};color:${textOn(back)};font:600 20px system-ui,sans-serif;text-align:center">
${icon ? `<img src="${escapeHtml(icon)}" alt="" width="96" height="96">\n` : ""}<div>${escapeHtml(details.name)}</div>
</div>
`;
}

// Opens a packed page: gzip in base64, holding the player and the project.
const UNPACK = `(async () => {
const bytes = Uint8Array.from(atob(document.getElementById("sprocket-packed").textContent), (c) => c.charCodeAt(0));
const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
const { css, js, data } = JSON.parse(await new Response(stream).text());
const add = (tag, text, to, props) => to[tag === "style" ? "prepend" : "append"](Object.assign(document.createElement(tag), { textContent: text }, props));
add("style", css, document.head);
add("script", data, document.body, { type: "application/json", id: "${PLAYER_DATA_ID}" });
add("script", js, document.body);
})().catch(() => { document.body.textContent = "This page needs a newer browser."; });`;

export const base64 = (bytes: Uint8Array) => {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

function scripts({ project, assets, icons, storage, player, packed, app }: PageOptions) {
  const data = safeJson({
    project: exportedProject(project),
    assets,
    ...(icons && Object.keys(icons).length && { icons }),
    storage,
    ...(app && { app }),
  });
  if ("inline" in player && packed) {
    const all = JSON.stringify({ ...player.inline, data });
    const bytes = gzipSync(new TextEncoder().encode(all), { level: 9, mtime: 0 });
    return `<script type="text/plain" id="sprocket-packed">${base64(bytes)}</script>
<script>${UNPACK}</script>`;
  }
  const js =
    "inline" in player
      ? `<script>${safeScript(player.inline.js)}</script>`
      : `<script src="${escapeHtml(player.js)}"></script>`;
  return `<script type="application/json" id="${PLAYER_DATA_ID}">${data}</script>
${js}`;
}

function styles({ player, packed }: PageOptions) {
  if (!("inline" in player)) return [`<link rel="stylesheet" href="${escapeHtml(player.css)}">`];
  return packed ? [] : [`<style>${safeStyle(player.inline.css)}</style>`];
}

export function pageHtml(options: PageOptions): string {
  const { details, head = [], serviceWorker } = options;
  const lines = [
    `<title>${escapeHtml(details.name)}</title>`,
    ...head,
    ...styles(options),
    // After the player's styles, which make the page white.
    ...(details.background ? [`<style>html,body{background:${details.background}}</style>`] : []),
  ];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${lines.join("\n")}
</head>
<body>
${loadingScreen(details, options.loadingIcon)}<div id="root"></div>
${scripts(options)}${
    serviceWorker
      ? `\n<script>if ("serviceWorker" in navigator) navigator.serviceWorker.register(${safeJson(serviceWorker)}).catch(() => {});</script>`
      : ""
  }
</body>
</html>
`;
}

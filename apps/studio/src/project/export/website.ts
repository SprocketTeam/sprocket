import type { ExportedApp } from "../../player/data.ts";
import { extensionOf } from "../assets.ts";
import type { AppDetails } from "../appDetails.ts";
import type { IconPaths } from "../icons.ts";
import { defaultsFor, PROJECT_SETTINGS, settingsOf, type Project } from "../model.ts";
import type { Pixels } from "../sheetCutter.ts";
import { framed, pngOf } from "./icons.ts";
import { base64, detailTags, pageHtml, type Player } from "./page.ts";
import { escapeHtml, fingerprint, safeJson } from "./text.ts";
import { encodePng } from "../png.ts";

export interface AssetBytes {
  id: string;
  type: string;
  bytes: Uint8Array;
}

/** Everything an exporter needs, with the pictures already read. */
export interface ExportInput {
  project: Project;
  details: AppDetails;
  storage: string;
  player: Player;
  assets: AssetBytes[];
  /** The outlines of the icons it uses. */
  icons?: IconPaths;
  /** The project's icon or the default one, square. */
  icon: Pixels;
  sharePicture?: { type: string; bytes: Uint8Array };
}

export type ExportedFiles = Record<string, Uint8Array | string>;

export interface WebsiteOptions {
  /** Adds the manifest that makes it installable. */
  manifest?: boolean;
  /** Adds a service worker, so it opens offline. */
  offline?: boolean;
  /** The website's address, which link previews need for the picture. */
  address?: string;
  app?: ExportedApp;
}

const utf8 = (text: string) => new TextEncoder().encode(text);

/** An https address ending in a slash, or nothing. */
export function siteAddress(typed: string | undefined): string | undefined {
  try {
    const url = new URL((typed ?? "").trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    url.search = "";
    url.hash = "";
    url.pathname = url.pathname.replace(/[^/]*\.html?$/, "").replace(/\/*$/, "/");
    return url.href;
  } catch {
    return undefined;
  }
}

function manifestOf(details: AppDetails) {
  return {
    name: details.name,
    short_name: details.name,
    ...(details.description && { description: details.description }),
    // Relative, so it works from any folder.
    start_url: "./",
    scope: "./",
    display: details.fullscreen === "start" ? "fullscreen" : "standalone",
    orientation: details.orientation,
    background_color: details.background || "#ffffff",
    theme_color: details.themeColor || details.background || "#ffffff",
    icons: [
      { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

// Caches are shared by every app on the site's origin, so each folder names its own.
const worker = (files: string[], version: string) => `const FILES = ${safeJson(files)};
const PREFIX = "sprocket:" + self.registration.scope + ":";
const CACHE = PREFIX + ${safeJson(version)};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(PREFIX) && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const home = new URL(self.registration.scope);
  if (url.origin !== home.origin) return;
  const isHome = url.pathname === home.pathname || url.pathname === home.pathname + "index.html";
  const key = request.mode === "navigate" && isHome ? home.href : request;
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(key))
      .then((found) => found || fetch(request)),
  );
});
`;

const dataUrl = (type: string, bytes: Uint8Array) => `data:${type};base64,${base64(bytes)}`;

/** One HTML file with everything inside. */
export async function webPage(
  input: ExportInput,
  packed = false,
  app?: ExportedApp,
): Promise<string> {
  const { project, details, storage, player, assets, icon, icons } = input;
  const png = async (size: number) => dataUrl("image/png", await pngOf(icon, size));
  return pageHtml({
    project,
    details,
    storage,
    icons,
    packed,
    ...(app && { app }),
    assets: Object.fromEntries(assets.map((a) => [a.id, dataUrl(a.type, a.bytes)])),
    player: { inline: player },
    ...(details.loadingScreen && { loadingIcon: await png(192) }),
    head: [
      ...(details.icon ? [`<link rel="icon" type="image/png" href="${await png(32)}">`] : []),
      ...detailTags(details),
    ],
  });
}

/** A website: every path is relative, so it works from any folder of any host. */
export async function websiteFiles(
  input: ExportInput,
  { manifest, offline, address, app }: WebsiteOptions = {},
): Promise<ExportedFiles> {
  const { project, details, storage, player, assets, icon, icons, sharePicture } = input;
  const files: ExportedFiles = {};
  const urls: Record<string, string> = {};
  for (const { id, type, bytes } of assets) {
    // Named by what's inside, so a host's cache never mixes an old file with a new page.
    const path = `assets/${fingerprint(bytes)}.${extensionOf(type)}`;
    files[path] = bytes;
    urls[id] = path;
  }
  const versioned = (path: string, text: string) => {
    const bytes = utf8(text);
    files[path] = bytes;
    return `${path}?v=${fingerprint(bytes)}`;
  };
  const js = versioned("player.js", player.js);
  const css = versioned("player.css", player.css);
  files["icons/icon-32.png"] = await pngOf(icon, 32);
  files["icons/icon-192.png"] = await pngOf(icon, 192);
  const head = [`<link rel="icon" type="image/png" href="icons/icon-32.png">`];
  if (manifest) {
    const back = details.themeColor || details.background || "#ffffff";
    files["icons/icon-512.png"] = await pngOf(icon, 512);
    // Android cuts icons to a circle, and iPhones paint see-through parts black.
    files["icons/maskable-512.png"] = await encodePng(framed(icon, 512, 0.72, back));
    files["icons/apple-touch-icon.png"] = await encodePng(framed(icon, 180, 1, back));
    files["manifest.webmanifest"] = `${JSON.stringify(manifestOf(details), null, 2)}\n`;
    head.push(
      `<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">`,
      `<link rel="manifest" href="manifest.webmanifest">`,
    );
  }
  let picture = "";
  if (sharePicture) {
    const path = `share.${extensionOf(sharePicture.type)}`;
    files[path] = sharePicture.bytes;
    picture = `${siteAddress(address) ?? ""}${path}`;
  }
  const url = siteAddress(address);
  head.push(
    ...detailTags(details, picture),
    ...(url ? [`<link rel="canonical" href="${escapeHtml(url)}">`] : []),
  );
  const html = pageHtml({
    project,
    details,
    assets: urls,
    icons,
    storage,
    player: { js, css },
    loadingIcon: "icons/icon-192.png",
    head,
    ...(offline && { serviceWorker: "sw.js" }),
    ...(app && { app }),
  });
  files["index.html"] = html;
  if (offline) {
    const listed = Object.keys(files).filter(
      (path) =>
        !["index.html", "player.js", "player.css"].includes(path) && !path.startsWith("share."),
    );
    const version = fingerprint(utf8(html + files["manifest.webmanifest"]));
    // "./" and not index.html: some hosts redirect that, and a redirect can't open a page.
    files["sw.js"] = worker(["./", js, css, ...listed], version);
  }
  return files;
}

/** itch.io's limits for a zip with a web game: https://itch.io/docs/creators/html5 */
export const ITCH_LIMITS = {
  files: 1000,
  bytes: 500 * 1024 * 1024,
  fileBytes: 200 * 1024 * 1024,
  path: 240,
};

export function itchProblems(files: ExportedFiles): string[] {
  const sizes = Object.entries(files).map(
    ([path, data]) => [path, typeof data === "string" ? utf8(data).length : data.length] as const,
  );
  const total = sizes.reduce((sum, [, size]) => sum + size, 0);
  return [
    ...(sizes.length > ITCH_LIMITS.files
      ? [`itch.io takes up to 1,000 files, and this has ${sizes.length.toLocaleString("en")}.`]
      : []),
    ...(total > ITCH_LIMITS.bytes ? ["itch.io takes up to 500 MB, and this is bigger."] : []),
    ...sizes.flatMap(([path, size]) => [
      ...(size > ITCH_LIMITS.fileBytes
        ? [`${path} is over itch.io's limit of 200 MB for one file.`]
        : []),
      ...(path.length > ITCH_LIMITS.path
        ? [`${path} is over itch.io's limit of 240 characters for a name.`]
        : []),
    ]),
  ];
}

/** The size to type into itch.io's embed options: a game's screen, or room for a page. */
export function embedSize(project: Project) {
  if (project.type !== "game") return { width: 960, height: 640 };
  const own = settingsOf(PROJECT_SETTINGS, project.settings);
  const usual = defaultsFor(PROJECT_SETTINGS);
  const side = (name: "width" | "height") =>
    Math.max(1, Math.round(Number(own[name]) || Number(usual[name])));
  return { width: side("width"), height: side("height") };
}

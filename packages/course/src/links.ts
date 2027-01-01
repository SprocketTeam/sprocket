import { DOMAIN, ORIGINS } from "./brand.ts";

// Every link to one of Sprocket's apps is made here, so it stays in development, on a fork, or in
// production, wherever it's shown.

/** `origin` is the page's own origin, for rendering on the server where there's no `window`. */
function sibling(
  sub: "site" | "studio" | "docs",
  devPort: number,
  configured: string | undefined,
  origin?: string,
): string {
  if (configured) return configured.replace(/\/$/, "");
  const from = origin ?? (typeof window === "undefined" ? undefined : window.location.origin);
  const { protocol, hostname } = new URL(from ?? "http://localhost");
  const web = /^https?:$/.test(protocol);
  if (import.meta.env.DEV)
    return `http${protocol === "https:" ? "s" : ""}://${web ? hostname : "localhost"}:${devPort}`;
  // The desktop app's page isn't on a site.
  if (!web || /(^|\.)localhost$/.test(hostname)) return ORIGINS[sub];
  const domain = hostname.replace(/^(www|studio|docs)\./, "");
  return sub === "site" ? `${protocol}//${domain}` : `${protocol}//${sub}.${domain}`;
}

export function studioUrl(origin?: string): string {
  return sibling("studio", 3001, import.meta.env.VITE_STUDIO_URL, origin);
}

export function siteUrl(origin?: string): string {
  return sibling("site", 3000, import.meta.env.VITE_SITE_URL, origin);
}

export function docsUrl(origin?: string): string {
  return sibling("docs", 3002, import.meta.env.VITE_DOCS_URL, origin);
}

/** A page of the docs, like `apps/styles`, or their home page. */
export function docsPageUrl(page = "", origin?: string): string {
  return page ? `${docsUrl(origin)}/${page}` : docsUrl(origin);
}

export function lessonUrl(lessonId: string, origin?: string): string {
  return `${studioUrl(origin)}/academy/${lessonId}`;
}

/** Every course, or one course's page. */
export function courseUrl(origin?: string, courseId?: string): string {
  return `${siteUrl(origin)}/academy${courseId ? `/${courseId}` : ""}`;
}

export function privacyUrl(origin?: string): string {
  return `${siteUrl(origin)}/privacy`;
}

export function termsUrl(origin?: string): string {
  return `${siteUrl(origin)}/terms`;
}

export function guidelinesUrl(origin?: string): string {
  return `${siteUrl(origin)}/guidelines`;
}

/** What a studio link opens once the editor loads: `?open=` with one of these. */
export type StudioOpen = "projects" | "cloud" | "new";

export function studioOpenUrl(open: StudioOpen, origin?: string): string {
  return `${studioUrl(origin)}/?open=${open}`;
}

/** Opens the studio's New Project with a template picked. */
export function templateUrl(templateId: string, origin?: string): string {
  return `${studioOpenUrl("new", origin)}&template=${encodeURIComponent(templateId)}`;
}

/** `teamId` for a team's project (ADR 0106). */
export function cloudProjectUrl(projectId: string, origin?: string, teamId?: string): string {
  const team = teamId ? `&team=${encodeURIComponent(teamId)}` : "";
  return `${studioUrl(origin)}/?project=${encodeURIComponent(projectId)}${team}`;
}

/** Opens the studio's New Project, for a project that goes in a team. */
export function newTeamProjectUrl(teamId: string, origin?: string): string {
  return `${studioOpenUrl("new", origin)}&team=${encodeURIComponent(teamId)}`;
}

/** The runner, for an iframe on any site (ADR 0063). */
export function embedUrl(templateId: string, origin?: string): string {
  return `${studioUrl(origin)}/embed?template=${encodeURIComponent(templateId)}`;
}

/** A shared project's page (ADR 0066). A public one goes on to `publicProjectUrl`. */
export function shareUrl(shareId: string, origin?: string): string {
  return `${siteUrl(origin)}/projects/id/${shareId}`;
}

/** A public project's page (ADR 0102). */
export function publicProjectUrl(number: number, origin?: string): string {
  return `${siteUrl(origin)}/projects/${number}`;
}

export function shareEmbedUrl(shareId: string, origin?: string): string {
  return `${studioUrl(origin)}/embed?share=${encodeURIComponent(shareId)}`;
}

/** The most URL parameters a project can have, and how long they can be together. */
export const MAX_URL_PARAMS = 20;
export const MAX_URL_PARAMS_LENGTH = 2000;

const URL_PARAMS_MESSAGE = "sprocket:url-params";

/** What an embed tells its page when the project changed its URL parameters. */
export const urlParamsMessage = (query: string) => ({ type: URL_PARAMS_MESSAGE, query });

/** The parameters in that message, or nothing when it's another message or holds too much. */
export function readUrlParamsMessage(data: unknown): URLSearchParams | undefined {
  if (!data || typeof data !== "object") return undefined;
  const { type, query }: { type?: unknown; query?: unknown } = data;
  if (type !== URL_PARAMS_MESSAGE || typeof query !== "string") return undefined;
  if (query.length > MAX_URL_PARAMS_LENGTH) return undefined;
  const params = new URLSearchParams(query);
  return params.size <= MAX_URL_PARAMS ? params : undefined;
}

/** A shared project's page passes what its address says to the project, as one parameter that can't change the embed's. */
export function withLinkValues(embed: string, params: URLSearchParams): string {
  const values = new URLSearchParams([...params].slice(0, MAX_URL_PARAMS)).toString();
  if (!values || values.length > MAX_URL_PARAMS_LENGTH) return embed;
  const url = new URL(embed);
  url.searchParams.set("values", values);
  return url.href;
}

/** Shows everything in a shared project and runs none of it, before someone makes a copy. */
export function sharePreviewUrl(shareId: string, origin?: string): string {
  return `${studioUrl(origin)}/preview/${shareId}`;
}

/** A shared project's file. */
export function shareFileUrl(shareId: string, origin?: string): string {
  return `${studioUrl(origin)}/api/shared/${encodeURIComponent(shareId)}/file`;
}

/** The same preview, for a `.sprocket` file from the web. */
export function projectFileUrl(fileUrl: string, origin?: string): string {
  return `${studioUrl(origin)}/preview?file=${encodeURIComponent(fileUrl)}`;
}

/**
 * The multiplayer rooms server. An exported page can be opened from anywhere, so outside
 * development this never follows the page's own address.
 */
export function roomsUrl(): string {
  const configured = import.meta.env.VITE_ROOMS_URL;
  if (configured) return configured.replace(/\/$/, "");
  if (import.meta.env.DEV && typeof location !== "undefined")
    return `ws://${location.hostname || "localhost"}:3003`;
  return `wss://rooms.${DOMAIN}`;
}

import { DOMAIN, ORIGINS } from "./brand.ts";
import { docsUrl, siteUrl, studioUrl } from "./links.ts";

/**
 * What a link that another person wrote does for a viewer (ADR 0117). open: it opens. ask: a dialog
 * shows the address first. off: there is no link, and nothing on the page has the address.
 */
export type OutsideLinks = "open" | "ask" | "off";

/** The rule. An account without a known age, like one that a school made, is treated as a child's. */
export function outsideLinksFor(
  viewer: { ageGroup?: string | null } | null | undefined,
): OutsideLinks {
  if (!viewer) return "ask";
  return viewer.ageGroup === "adult" ? "open" : viewer.ageGroup === "teen" ? "ask" : "off";
}

/** Where an address leads: Sprocket's own pages, another site, or a node of the same page (`#Name`). */
export type LinkTarget =
  | { kind: "sprocket" | "outside"; url: URL }
  | { kind: "part"; name: string };

/** `origin` is the page's own. Nothing for an address that isn't a full http or https one. */
export function linkTarget(address: string, origin?: string): LinkTarget | undefined {
  const text = address.trim();
  if (/^#./.test(text)) return { kind: "part", name: text.slice(1) };
  if (!/^https?:\/\//i.test(text)) return undefined;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return undefined;
  }
  // "https://google.com@example.com" goes to example.com, and shouldn't look like it doesn't.
  url.username = url.password = "";
  return { kind: isSprocketAddress(url, origin) ? "sprocket" : "outside", url };
}

function isSprocketAddress(url: URL, origin?: string): boolean {
  if (url.protocol === "https:" && !url.port)
    if (url.hostname === DOMAIN || url.hostname.endsWith(`.${DOMAIN}`)) return true;
  const own = [...Object.values(ORIGINS), siteUrl(origin), studioUrl(origin), docsUrl(origin)];
  return own.includes(url.origin);
}

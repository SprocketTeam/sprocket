import { DOMAIN, planOf, type Feature, type Plan } from "@sprocket/course";
import { env } from "cloudflare:workers";
import type { AccountInfo } from "./client.ts";

// Server only. The site is the account server (ADR 0034): the studio sends it the request's
// session cookie or the desktop app's bearer token and gets back who it is and what they may do.

export function siteOrigin(): string {
  const configured = env.SITE_URL;
  if (typeof configured === "string" && configured) return configured.replace(/\/$/, "");
  return import.meta.env.DEV ? "http://localhost:3000" : `https://${DOMAIN}`;
}

export class SiteUnreachable extends Error {}

const cache = new WeakMap<Request, Promise<AccountInfo>>();

/** What the site says about this request's account; asked once per request. */
export function siteAccount(request: Request): Promise<AccountInfo> {
  let found = cache.get(request);
  if (!found) {
    found = ask(request);
    cache.set(request, found);
  }
  return found;
}

async function ask(request: Request): Promise<AccountInfo> {
  const headers = new Headers({ accept: "application/json" });
  for (const name of ["cookie", "authorization"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const response = await fetch(`${siteOrigin()}/api/account`, { headers }).catch(() => null);
  if (!response?.ok) throw new SiteUnreachable("Couldn't reach the account server.");
  return (await response.json()) as AccountInfo;
}

export interface Signed {
  userId: string;
  email: string;
  plan: Plan;
  features: Feature[];
  /** On Sprocket's own team, and may open courses before they're out. */
  staff: boolean;
}

/** The signed-in account, or null. */
export async function signedIn(request: Request): Promise<Signed | null> {
  const info = await siteAccount(request);
  if (!info.user) return null;
  return {
    userId: info.user.id,
    email: info.user.email,
    plan: planOf(info.plan),
    features: info.features,
    staff: info.previewsCourses === true,
  };
}

/**
 * Whose data this is, also for a banned account, which the site answers with no `user` (ADR 0081).
 * Only for downloading and deleting what they keep.
 */
export async function signedInOrBanned(request: Request): Promise<{
  userId: string;
  /** The organization whose teams have work that they may take a copy of (ADR 0109). */
  copiesFrom?: string | null;
} | null> {
  const info: AccountInfo & { banned?: { id: string } } = await siteAccount(request);
  const userId = info.user?.id ?? info.banned?.id;
  return userId ? { userId, copiesFrom: info.copiesFrom } : null;
}

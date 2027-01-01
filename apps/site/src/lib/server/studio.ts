import { studioUrl, type ListedProject } from "@sprocket/course";
import { appsSecret, studioOrigin } from "./settings.ts";

// The studio keeps projects and lesson progress, and asks this site who the cookie belongs to.
export async function fromStudio<T>(request: Request, path: string): Promise<T | null> {
  const cookie = request.headers.get("cookie");
  if (!cookie) return null;
  const response = await fetch(`${studioUrl(new URL(request.url).origin)}${path}`, {
    headers: { accept: "application/json", cookie },
    signal: AbortSignal.timeout(4000),
  }).catch(() => null);
  return response?.ok ? ((await response.json().catch(() => null)) as T | null) : null;
}

// These are about an account that may not be the visitor's, so the secret stands in for a cookie.
export async function askStudio(path: string, init: RequestInit = {}): Promise<Response | null> {
  const secret = appsSecret();
  if (!secret) return null;
  return fetch(`${studioOrigin()}/api/shared/${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
      "x-sprocket-apps-secret": secret,
    },
    signal: init.signal ?? AbortSignal.timeout(4000),
  }).catch(() => null);
}

/** Whether the studio's server is asking. The answer to `askStudio` in the other direction. */
export function fromStudioServer(request: Request): boolean {
  const secret = appsSecret();
  const given = request.headers.get("x-sprocket-apps-secret") ?? "";
  if (!secret || given.length !== secret.length) return false;
  let different = 0;
  for (let i = 0; i < secret.length; i++) different |= secret.charCodeAt(i) ^ given.charCodeAt(i);
  return different === 0;
}

/** The projects someone shows on their profile, or null when the studio doesn't answer. */
export async function listedProjects(userId: string): Promise<ListedProject[] | null> {
  const response = await askStudio(`listed/${encodeURIComponent(userId)}`);
  const body = response?.ok
    ? ((await response.json().catch(() => null)) as { projects?: ListedProject[] } | null)
    : null;
  return body?.projects ?? null;
}

/** Shared projects keep their maker's username, and someone else can take the old one. */
export async function renameShares(userId: string, username: string) {
  const response = await askStudio("username", {
    method: "POST",
    body: JSON.stringify({ userId, username }),
  });
  if (!response?.ok) console.error("Shared projects still show an old username.", userId);
}

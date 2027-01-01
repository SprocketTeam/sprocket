import { env } from "cloudflare:workers";
import { siteOrigin } from "../account/session.ts";
import { serveValues } from "./serve.ts";

// Server only: the one thing an app's token opens in the studio (ADR 0065), its person's cloud
// variables for the app's one project. It runs before the studio's own access check, which knows
// only sessions, and turns the token away everywhere else.

/** `ACCESS_PREFIX` in the site's `lib/server/apps.ts`. */
const PREFIX = "sprocket_at_";
const VALUES = /^\/api\/x\/sprocket\.cloud-blocks\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

// The site's `auth.ts` has the same one.
const DEV_APPS_SECRET = "sprocket-development-apps-secret";
export const appsSecret = () =>
  typeof env.APPS_SECRET === "string" && env.APPS_SECRET !== ""
    ? env.APPS_SECRET
    : import.meta.env.DEV
      ? DEV_APPS_SECRET
      : undefined;

// `*` never comes with cookies, so another site can't use the person's own session here.
const HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-max-age": "600",
  "cache-control": "no-store",
};
const fail = (error: string, status: number) =>
  Response.json({ error }, { status, headers: HEADERS });

interface Checked {
  userId: string;
  project: string | null;
}

/** The answer for a request from an app, or null for the studio's own requests. */
export async function appAccess(request: Request): Promise<Response | null> {
  const project = VALUES.exec(new URL(request.url).pathname)?.[1];
  const token = /^bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  const secret = appsSecret();
  if (!token?.startsWith(PREFIX)) {
    const preflight =
      request.method === "OPTIONS" && request.headers.has("access-control-request-method");
    return project && secret && preflight
      ? new Response(null, { status: 204, headers: HEADERS })
      : null;
  }
  if (!project || (request.method !== "GET" && request.method !== "POST"))
    return fail("An app can only use its cloud variables.", 403);
  if (!secret) return fail("Sign in with Sprocket is off.", 503);
  const response = await fetch(`${siteOrigin()}/api/auth/apps/check`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-sprocket-apps-secret": secret },
    body: JSON.stringify({ token }),
  }).catch(() => null);
  if (response?.status === 401) return fail("Sign in again.", 401);
  if (!response?.ok) return fail("Couldn't reach the account server.", 503);
  const { userId, project: own } = (await response.json()) as Checked;
  if (own !== project) return fail("This app can't use that project's cloud variables.", 403);
  // Counted apart from the studio, so an app can't use up its person's requests there.
  const values = await serveValues(request, project, userId, `app:${project}:${userId}`);
  const copy = new Response(values.body, values);
  for (const [name, value] of Object.entries(HEADERS)) copy.headers.set(name, value);
  return copy;
}

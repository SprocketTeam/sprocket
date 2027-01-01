import { DOMAIN } from "@sprocket/course";
import { env } from "void/env";

// Apart from `auth.ts`, because `server.ts` can't load the sign-up code before a request.

/** How many accounts free storage has room for. */
export const accountLimit = () => Number(env.ACCOUNT_LIMIT) || 1000;

/** For links in emails that no request asked for. */
export const siteOrigin = () =>
  env.BETTER_AUTH_URL || (import.meta.env.DEV ? "http://localhost:3000" : `https://${DOMAIN}`);

// Declared in `env.ts`; set locally in `.env` and in production with `void secret put`.
export function setting(key: string): string | undefined {
  const value = (env as unknown as Record<string, unknown>)[key];
  return typeof value === "string" && value !== "" ? value : undefined;
}

// The studio's `cloud/appAccess.ts` has the same one.
const DEV_APPS_SECRET = "sprocket-development-apps-secret";

/** Shared with the studio, which checks apps' tokens here. Sign in with Sprocket is off without it. */
export const appsSecret = () =>
  setting("APPS_SECRET") ?? (import.meta.env.DEV ? DEV_APPS_SECRET : undefined);

export function cookieDomain(): string | undefined {
  return setting("AUTH_COOKIE_DOMAIN") ?? (import.meta.env.DEV ? undefined : DOMAIN);
}

export function studioOrigin(): string {
  const domain = cookieDomain();
  return setting("STUDIO_URL") ?? (domain ? `https://studio.${domain}` : "http://localhost:3001");
}

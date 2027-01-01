import { siteOrigin } from "../account/session.ts";
import { appsSecret } from "./appAccess.ts";

/** A question that only the studio's server may ask the site. Null when it doesn't answer. */
export async function askSite(path: string, body: object): Promise<Response | null> {
  const secret = appsSecret();
  if (!secret) return null;
  return fetch(`${siteOrigin()}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-sprocket-apps-secret": secret },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(6000),
  }).catch(() => null);
}

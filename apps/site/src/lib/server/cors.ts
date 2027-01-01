import { isDesktopOrigin } from "./desktopOrigins.ts";

// Apps use these from any site, with a token or a code and never with cookies (ADR 0065).
const APP_PATHS = new Set([
  "/api/auth/oauth2/token",
  "/api/auth/oauth2/revoke",
  "/api/auth/apps/me",
]);

// The bundled desktop app calls the account API from its own origin with a bearer token, never cookies.
export function corsHeaders(request: Request): Record<string, string> | null {
  const origin = request.headers.get("origin");
  if (origin && APP_PATHS.has(new URL(request.url).pathname))
    return {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "authorization, content-type",
      "access-control-max-age": "600",
    };
  if (!isDesktopOrigin(origin) || !new URL(request.url).pathname.startsWith("/api/")) return null;
  return {
    "access-control-allow-origin": origin!,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "authorization, content-type",
    "access-control-expose-headers": "set-auth-token",
    "access-control-max-age": "600",
    vary: "origin",
  };
}

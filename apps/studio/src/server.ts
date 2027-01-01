import handler from "@tanstack/react-start/server-entry";
import { isDesktopOrigin } from "./account/desktopOrigins.ts";
import { siteAccount, siteOrigin, SiteUnreachable } from "./account/session.ts";
import { appAccess } from "./cloud/appAccess.ts";
import { exampleFile } from "./examples.ts";
import { serverErrorResponse } from "./serverError.ts";

// Lessons need an account (ADR 0036). Everything else opens signed out, and each API route checks for itself.
async function lessonGate(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  const page = request.method === "GET" && !!request.headers.get("accept")?.includes("text/html");
  if (!page || !url.pathname.startsWith("/lesson/")) return null;
  try {
    if ((await siteAccount(request)).user) return null;
  } catch (error) {
    if (!(error instanceof SiteUnreachable)) throw error;
    console.error(`Couldn't reach the account server at ${siteOrigin()}.`);
    return serverErrorResponse(request);
  }
  const location = `${siteOrigin()}/signin?next=${encodeURIComponent(url.href)}`;
  return new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } });
}

// The bundled desktop app calls the API from its own origin with a bearer token, never cookies.
function corsHeaders(request: Request): Record<string, string> | null {
  const origin = request.headers.get("origin");
  if (!isDesktopOrigin(origin) || !new URL(request.url).pathname.startsWith("/api/")) return null;
  return {
    "access-control-allow-origin": origin!,
    "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
    "access-control-allow-headers": "authorization, content-type",
    "access-control-expose-headers": "set-auth-token, x-updated-at",
    "access-control-max-age": "600",
    vary: "origin",
  };
}

function withHeaders(response: Response, headers: Record<string, string> | null): Response {
  if (!headers) return response;
  const copy = new Response(response.body, response);
  for (const [name, value] of Object.entries(headers)) copy.headers.set(name, value);
  return copy;
}

// h3 answers unhandled errors with JSON; swap that for a page.
export default {
  async fetch(request: Request, ...rest: unknown[]) {
    const cors = corsHeaders(request);
    if (cors && request.method === "OPTIONS")
      return new Response(null, { status: 204, headers: cors });
    return withHeaders(await serve(request, rest), cors);
  },
};

async function serve(request: Request, rest: unknown[]): Promise<Response> {
  try {
    const example = await exampleFile(request);
    if (example) return example;
    const app = await appAccess(request);
    if (app) return app;
    const denied = await lessonGate(request);
    if (denied) return denied;
    const response = await (handler.fetch as (...a: unknown[]) => Promise<Response>)(
      request,
      ...rest,
    );
    const json = response.headers.get("content-type")?.includes("application/json");
    if (response.status >= 500 && json && request.headers.get("accept")?.includes("text/html"))
      return serverErrorResponse(request);
    return response;
  } catch (error) {
    console.error(error);
    return serverErrorResponse(request);
  }
}

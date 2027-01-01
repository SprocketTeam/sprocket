import { env } from "cloudflare:workers";

// Example projects are static files that embeds and the desktop app download from another origin.
export async function exampleFile(request: Request): Promise<Response | null> {
  if (!new URL(request.url).pathname.startsWith("/examples/")) return null;
  const { ASSETS } = env as { ASSETS?: { fetch(request: Request): Promise<Response> } };
  if (!ASSETS) return null;
  const found = await ASSETS.fetch(request);
  const response = new Response(found.body, found);
  response.headers.set("Access-Control-Allow-Origin", "*");
  return response;
}

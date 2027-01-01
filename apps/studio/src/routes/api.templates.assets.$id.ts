import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";
import { bundledArt } from "../project/templateArt.ts";
import { templateArt, templateFile } from "../project/templateAssets.ts";
// Loading the templates registers their pictures.
import "../project/templates.ts";
import { templateSoundPath } from "../project/templateSounds.ts";

// A template's picture, sound or font by asset id. Pictures are drawn in code; the rest are static files (`public/templates`).
export const Route = createFileRoute("/api/templates/assets/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const art = templateArt(params.id) ?? bundledArt(params.id);
        if (art)
          return new Response(art, { headers: { ...CORS, ...CACHE, "Content-Type": art.type } });
        const file = templateFile(params.id) ?? templateSoundPath(params.id);
        if (file) {
          const url = new URL(file, request.url).href;
          const found = await ASSETS?.fetch(new Request(url)).catch(() => undefined);
          if (found?.ok) {
            const type = found.headers.get("Content-Type") ?? "application/octet-stream";
            return new Response(found.body, {
              headers: { ...CORS, ...CACHE, "Content-Type": type },
            });
          }
          // The development server has the files, but no binding for them.
          return new Response(null, { status: 302, headers: { ...CORS, Location: url } });
        }
        return new Response("No such asset.", { status: 404, headers: CORS });
      },
    },
  },
});

const { ASSETS } = env as { ASSETS?: { fetch(request: Request): Promise<Response> } };
const CORS = { "Access-Control-Allow-Origin": "*" };
const CACHE = { "Cache-Control": "public, max-age=86400" };

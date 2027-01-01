import { storage } from "void/storage";
import { templateAssetKey, templateKey } from "./templateKeys.ts";

// Templates as `scripts/templates/publish.ts` puts them in storage.

const CORS = { "Access-Control-Allow-Origin": "*" };

async function send(key: string, cache: string) {
  const file = await storage.get(key);
  if (!file) return new Response("No such template.", { status: 404, headers: CORS });
  return new Response(file.body, {
    headers: {
      ...CORS,
      "Cache-Control": cache,
      "Content-Type": file.httpMetadata?.contentType ?? "application/octet-stream",
    },
  });
}

export const templateFromStorage = (id = "") => send(templateKey(id), "no-store");

export const templateAssetFromStorage = (id: string) =>
  send(templateAssetKey(/^[\w.-]+$/.test(id) ? id : ""), "public, max-age=86400");

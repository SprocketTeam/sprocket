import { createFileRoute } from "@tanstack/react-router";
import { db } from "void/db";
import { publishersOf } from "#lib/server/extensionSubmissions.ts";

const MOST = 50;

/** Whose extensions are at these addresses. Any studio asks it, also a desktop app or a fork. */
async function answer(request: Request): Promise<Response> {
  const urls = new URL(request.url).searchParams.getAll("url").slice(0, MOST);
  return Response.json(await publishersOf(db, [...new Set(urls)]), {
    headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" },
  });
}

export const Route = createFileRoute("/api/publishers")({
  server: { handlers: { GET: ({ request }) => answer(request) } },
});

import { createFileRoute } from "@tanstack/react-router";
import { db } from "void/db";
import { postOnly } from "#lib/server/postOnly.ts";
import { dropShares, readShareIds } from "#lib/server/shareEnded.ts";
import { fromStudioServer } from "#lib/server/studio.ts";

const reply = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// Shares that ended for good (ADR 0090). Only the studio's server may say so.
async function answer(request: Request): Promise<Response> {
  if (!fromStudioServer(request)) return reply({ error: "Nothing here." }, 404);
  const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = readShareIds(body?.ids);
  if (!ids) return reply({ error: "Send which shares ended." }, 400);
  await dropShares(db, ids);
  return reply({ ok: true });
}

export const Route = createFileRoute("/api/share-ended")({
  server: { handlers: postOnly(answer) },
});

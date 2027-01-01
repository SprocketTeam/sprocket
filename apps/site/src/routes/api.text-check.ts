import { createFileRoute } from "@tanstack/react-router";
import { SHARE_ID } from "@sprocket/course";
import { db, eq } from "void/db";
import { user } from "../../db/schema.ts";
import { postOnly } from "#lib/server/postOnly.ts";
import { fromStudioServer } from "#lib/server/studio.ts";
import { checker } from "#lib/server/textModel.ts";
import { dropReview, reviewText } from "#lib/server/textReview.ts";

const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });

/** Only for the studio's server: a shared project's new name or tagline, or without `text`, that it has none waiting. */
async function answer(request: Request): Promise<Response> {
  if (!fromStudioServer(request)) return fail("Nothing here.", 404);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const { kind, targetId, userId, text } = body ?? {};
  if (
    (kind !== "project" && kind !== "tagline") ||
    typeof targetId !== "string" ||
    !SHARE_ID.test(targetId)
  )
    return fail("Send what the text is for.", 400);
  if (text === undefined) {
    await dropReview(db, kind, targetId);
    return Response.json({ ok: true }, { headers });
  }
  if (typeof text !== "string" || !text || text.length > 1000 || typeof userId !== "string")
    return fail("Send a text and who wrote it.", 400);
  const [writer] = await db.select({ id: user.id }).from(user).where(eq(user.id, userId));
  if (!writer) return fail("Nobody has that account.", 404);
  const status = await reviewText({ kind, userId, targetId, text }, checker);
  return Response.json({ status }, { headers });
}

export const Route = createFileRoute("/api/text-check")({
  server: { handlers: postOnly(answer) },
});

import { db, eq } from "void/db";
import { sharingBan, sharingPause } from "../../db/schema.ts";

// Server only: who can't share, and whose shared projects are hidden (ADR 0081). The site decides, and tells the studio.

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) =>
  Response.json({ error }, { status, headers: NO_STORE });

/** Whether what someone shared is hidden now: by a ban, or while an organization manages the account. */
export async function sharingBanned(userId: string): Promise<boolean> {
  const [[ban], [pause]] = await Promise.all([
    db.select({ until: sharingBan.until }).from(sharingBan).where(eq(sharingBan.userId, userId)),
    db
      .select({ userId: sharingPause.userId })
      .from(sharingPause)
      .where(eq(sharingPause.userId, userId)),
  ]);
  return !!pause || (!!ban && (!ban.until || ban.until.getTime() > Date.now()));
}

/** `/api/shared/pause/<user>`, only for the site's server: POST hides what they shared, DELETE shows it (ADR 0109). */
export async function serveSharingPause(request: Request, userId: string): Promise<Response> {
  if (!userId) return fail("Nothing here.", 404);
  if (request.method === "DELETE")
    await db.delete(sharingPause).where(eq(sharingPause.userId, userId));
  else if (request.method === "POST")
    await db.insert(sharingPause).values({ userId, createdAt: new Date() }).onConflictDoNothing();
  else return fail("Nothing here.", 405);
  return Response.json({ ok: true }, { headers: NO_STORE });
}

/** `/api/shared/ban/<user>`, only for the site's server: POST `{ until }` starts one, DELETE ends it. */
export async function serveSharingBan(request: Request, userId: string): Promise<Response> {
  if (!userId) return fail("Nothing here.", 404);
  if (request.method === "DELETE") {
    await db.delete(sharingBan).where(eq(sharingBan.userId, userId));
    return Response.json({ ok: true }, { headers: NO_STORE });
  }
  if (request.method !== "POST") return fail("Nothing here.", 405);
  const body = (await request.json().catch(() => null)) as { until?: unknown } | null;
  const given = body?.until;
  // Null has to be sent: a missing time would hide someone's projects for good.
  if (given !== null && !(typeof given === "number" && Number.isSafeInteger(given) && given > 0))
    return fail("Send when it ends.", 400);
  const until = given === null ? null : new Date(given);
  await db
    .insert(sharingBan)
    .values({ userId, until, createdAt: new Date() })
    .onConflictDoUpdate({ target: sharingBan.userId, set: { until, createdAt: new Date() } });
  return Response.json({ ok: true }, { headers: NO_STORE });
}

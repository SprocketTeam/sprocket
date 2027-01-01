import { SHARE_ID } from "@sprocket/course";
import { and, db, eq, gt, inArray, isNull, notExists, or } from "void/db";
import { sharedProject, sharingBan, sharingPause } from "../../db/schema.ts";
import { fail, NO_STORE } from "./shareStore.ts";

// Server only: what the site asks about shared projects it keeps only the ids of (ADR 0089).

/** D1 takes 100 values in one query. The site keeps to this in `picks.ts` and `likes.ts`. */
const MOST_ASKED = 90;

/** `/api/shared/picked`, only for the site's server: which of these projects people can open now, and whose they are. */
export async function servePicked(request: Request, off: boolean): Promise<Response> {
  if (request.method !== "POST") return fail("Nothing here.", 405);
  const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
  if (!Array.isArray(body?.ids) || body.ids.length > MOST_ASKED)
    return fail(`Send up to ${MOST_ASKED} projects.`, 400);
  const ids = body.ids.filter((id): id is string => typeof id === "string" && SHARE_ID.test(id));
  if (off || !ids.length) return Response.json({ projects: [] }, { headers: NO_STORE });
  const banned = db
    .select({ userId: sharingBan.userId })
    .from(sharingBan)
    .where(
      and(
        eq(sharingBan.userId, sharedProject.userId),
        or(isNull(sharingBan.until), gt(sharingBan.until, new Date())),
      ),
    );
  const paused = db
    .select({ userId: sharingPause.userId })
    .from(sharingPause)
    .where(eq(sharingPause.userId, sharedProject.userId));
  const rows = await db
    .select({
      id: sharedProject.id,
      name: sharedProject.name,
      userId: sharedProject.userId,
      username: sharedProject.username,
      audience: sharedProject.audience,
      updatedAt: sharedProject.updatedAt,
    })
    .from(sharedProject)
    .where(
      and(
        inArray(sharedProject.id, ids),
        isNull(sharedProject.removedAt),
        isNull(sharedProject.hiddenAt),
        notExists(banned),
        notExists(paused),
      ),
    );
  return Response.json(
    { projects: rows.map((row) => ({ ...row, updatedAt: row.updatedAt.getTime() })) },
    { headers: NO_STORE },
  );
}

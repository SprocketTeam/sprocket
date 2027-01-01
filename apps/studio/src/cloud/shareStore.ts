import { waitUntil } from "cloudflare:workers";
import { db, eq } from "void/db";
import { storage } from "void/storage";
import {
  publicProject,
  publicRoom,
  shareDay,
  sharedProject,
  shareReport,
} from "../../db/schema.ts";
import { askSite } from "./askSite.ts";
import { deleteServerScripts } from "./matches.ts";
import { dropVersions } from "./shareVersions.ts";

// Server only: what sharing (`shares.ts`) and reports of it (`reports.ts`) both use.

export const NO_STORE = { "Cache-Control": "no-store" };
export const OPEN = { ...NO_STORE, "Access-Control-Allow-Origin": "*" };
export const fail = (error: string, status: number, headers: HeadersInit = NO_STORE) =>
  Response.json({ error }, { status, headers });

export type Share = typeof sharedProject.$inferSelect;

export const keyFor = (userId: string, id: string) => `shares/${userId}/${id}.sprocket`;

/** A public project's number. One that isn't public anymore keeps it, for if it's public again. */
export async function numberFor(shareId: string): Promise<number> {
  const find = async () => {
    const [row] = await db
      .select({ number: publicProject.number })
      .from(publicProject)
      .where(eq(publicProject.shareId, shareId));
    return row?.number;
  };
  const had = await find();
  if (had !== undefined) return had;
  // Only for a new one, because an insert that finds a conflict uses up a number too.
  await db.insert(publicProject).values({ shareId, publishedAt: new Date() }).onConflictDoNothing();
  return (await find())!;
}

/** The site takes this many at a time. */
export const MOST_ENDED = 50;

/**
 * Deletes what the site keeps about shares: likes, comments, and a name that waits. Nobody waits for
 * it, and the site's daily job finds what it missed (ADR 0090).
 */
async function tellSite(ids: string[]) {
  for (let i = 0; i < ids.length; i += MOST_ENDED) {
    const response = await askSite("/api/share-ended", { ids: ids.slice(i, i + MOST_ENDED) });
    if (!response?.ok) console.error("The site didn't delete what it has about a share.");
  }
}

export async function endShares(shares: Pick<Share, "id" | "userId">[]) {
  for (const share of shares) {
    await storage.delete(keyFor(share.userId, share.id));
    await dropVersions(share);
    await deleteServerScripts(share);
    await db.delete(publicProject).where(eq(publicProject.shareId, share.id));
    await db.delete(publicRoom).where(eq(publicRoom.shareId, share.id));
    await db.delete(shareDay).where(eq(shareDay.shareId, share.id));
    await db.delete(shareReport).where(eq(shareReport.shareId, share.id));
    await db.delete(sharedProject).where(eq(sharedProject.id, share.id));
  }
  // Last, so nothing new arrives about a share that is still there.
  waitUntil(
    tellSite(shares.map(({ id }) => id)).catch((error: unknown) =>
      console.error("Couldn't tell the site that a share ended.", error),
    ),
  );
}

export const endShare = (share: Pick<Share, "id" | "userId">) => endShares([share]);

/** In `removedReason` while a project is hidden: its owner stopped sharing it before staff looked. */
export const ENDED = "ended-by-owner";
export const endedByOwner = (share: Share) => !share.removedAt && share.removedReason === ENDED;

export const fromElsewhere = (request: Request) => {
  const origin = request.headers.get("origin");
  // The desktop app sends a bearer token, never cookies, so its origin is fine (server.ts).
  return (
    !!origin && origin !== new URL(request.url).origin && !request.headers.get("authorization")
  );
};

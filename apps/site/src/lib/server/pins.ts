import { SHARE_ID, type ListedProject } from "@sprocket/course";
import { and, asc, eq, sql } from "void/db";
import { profilePin } from "../../../db/schema.ts";
import { MOST_PINS, type ProfileProject } from "../profile/pinned.ts";
import { mayMeet, takeTurn } from "./follows.ts";
import { among, insertFrom } from "./orgAccess.ts";
import type { Database } from "./notify.ts";

// Pinned projects on a profile. The studio's list has only what's public now, so a pin never shows more than that.

export const PINS_A_DAY = 200;

/** The projects someone's profile lists. Null when the studio doesn't answer. */
export type AskListed = (userId: string) => Promise<ListedProject[] | null>;

/** In the order they were pinned, also the ones that don't show now. */
export async function pinnedIds(db: Pick<Database, "select">, userId: string): Promise<string[]> {
  const rows = await db
    .select({ id: profilePin.shareId })
    .from(profilePin)
    .where(eq(profilePin.userId, userId))
    .orderBy(asc(profilePin.createdAt), profilePin.shareId);
  return rows.map(({ id }) => id);
}

/** The projects on someone's profile, with the pinned ones first. */
export async function listedWithPins(
  db: Pick<Database, "select">,
  ask: AskListed,
  userId: string,
): Promise<ProfileProject[] | null> {
  const [listed, ids] = await Promise.all([ask(userId), pinnedIds(db, userId)]);
  if (!listed) return null;
  const pinned = ids
    .flatMap((id) => listed.find((project) => project.id === id) ?? [])
    .slice(0, MOST_PINS);
  return [
    ...pinned.map((project) => ({ ...project, pinned: true })),
    ...listed
      .filter((project) => !pinned.includes(project))
      .map((project) => ({ ...project, pinned: false })),
  ];
}

export type PinAnswer = "pinned" | "refused" | "often" | "offline" | "gone" | "full";

export async function pinProject(
  db: Database,
  ask: AskListed,
  userId: string,
  shareId: string,
  now = Date.now(),
): Promise<PinAnswer> {
  if (!(await mayMeet(db, userId, now))) return "refused";
  if (!SHARE_ID.test(shareId)) return "gone";
  if (!(await takeTurn(db, userId, "pin", PINS_A_DAY, now))) return "often";
  const listed = await ask(userId);
  if (!listed) return "offline";
  if (!listed.some((project) => project.id === shareId)) return "gone";
  const ids = listed.map((project) => project.id);
  // Counted in the same statement, so many at once can't pass the limit. Only the ones that show count.
  const added = await insertFrom(
    db,
    profilePin,
    { userId, shareId, createdAt: now },
    sql`where (select count(*) from ${profilePin} where ${and(
      eq(profilePin.userId, userId),
      among(profilePin.shareId, ids),
    )}) < ${MOST_PINS}`,
  )
    .onConflictDoNothing()
    .returning({ id: profilePin.shareId });
  return added.length || (await pinnedIds(db, userId)).includes(shareId) ? "pinned" : "full";
}

export async function unpinProject(db: Pick<Database, "delete">, userId: string, shareId: string) {
  await db
    .delete(profilePin)
    .where(and(eq(profilePin.userId, userId), eq(profilePin.shareId, shareId)));
}

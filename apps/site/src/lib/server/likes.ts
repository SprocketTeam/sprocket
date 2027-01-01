import { SHARE_ID } from "@sprocket/course";
import { and, count, desc, eq, inArray, sql } from "void/db";
import { aiDay, projectLike } from "../../../db/schema.ts";
import { edited } from "../dashboard/format.ts";
import type { ShownProject } from "../explore/picks.ts";
import type { LikeState } from "../likes/state.ts";
import { notify, type Database } from "./notify.ts";
import { ownersOf, profilesShown } from "./owners.ts";
import type { AskShared } from "./sharedProjects.ts";

// Likes of shared projects (ADR 0089). These take what they need, so tests run them in Node.

export type StandingOf = (userId: string) => Promise<{ meets: boolean }>;

export interface LikeWorld {
  db: Database;
  ask: AskShared;
  standing: StandingOf;
  now?: number;
}

export const LIKES_A_DAY = 200;
/** The most the studio answers about at once. */
const MOST_LIKED = 90;

export async function likeCounts(db: Database, ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await db
    .select({ id: projectLike.shareId, likes: count() })
    .from(projectLike)
    .where(inArray(projectLike.shareId, ids))
    .groupBy(projectLike.shareId);
  return new Map(rows.map(({ id, likes }) => [id, likes]));
}

const mine = (shareId: string, userId: string) =>
  and(eq(projectLike.shareId, shareId), eq(projectLike.userId, userId));

async function likes(db: Database, shareId: string, userId: string) {
  const rows = await db
    .select({ id: projectLike.shareId })
    .from(projectLike)
    .where(mine(shareId, userId));
  return rows.length > 0;
}

/** What the project's page shows. Null when nobody can like it, whatever the reason. */
export async function likeState(
  db: Database,
  standing: StandingOf,
  shareId: string,
  ownerId: string | undefined,
  viewerId: string | undefined,
): Promise<LikeState | null> {
  if (!ownerId || !(await standing(ownerId)).meets) return null;
  const [counts, liked, viewer] = await Promise.all([
    likeCounts(db, [shareId]),
    viewerId ? likes(db, shareId, viewerId) : false,
    viewerId ? standing(viewerId) : null,
  ]);
  const can = !viewerId ? "sign-in" : viewer?.meets || liked ? "yes" : "no";
  return { count: counts.get(shareId) ?? 0, liked, can };
}

/** Counts a like toward the day's, in one statement, so many at once can't pass the limit. */
async function underLimit(db: Database, userId: string, now: number) {
  const day = new Date(now).toISOString().slice(0, 10);
  const rows = await db
    .insert(aiDay)
    .values({ day: `${day}:like:${userId}`, used: 1 })
    .onConflictDoUpdate({
      target: aiDay.day,
      set: { used: sql`${aiDay.used} + 1` },
      setWhere: sql`${aiDay.used} < ${LIKES_A_DAY}`,
    })
    .returning({ used: aiDay.used });
  return rows.length > 0;
}

export type LikeAnswer = "liked" | "refused" | "often" | "offline" | "gone";

export async function like(
  { db, ask, standing, now = Date.now() }: LikeWorld,
  userId: string,
  shareId: string,
): Promise<LikeAnswer> {
  if (!(await standing(userId)).meets) return "refused";
  if (!SHARE_ID.test(shareId)) return "gone";
  if (!(await underLimit(db, userId, now))) return "often";
  const found = await ask([shareId]);
  if (!found) return "offline";
  const project = found.find((p) => p.id === shareId);
  if (!project) return "gone";
  if (!(await standing(project.userId)).meets) return "gone";
  const added = await db
    .insert(projectLike)
    .values({ shareId, userId, createdAt: new Date(now) })
    .onConflictDoNothing()
    .returning({ id: projectLike.shareId });
  if (added.length)
    // The like is saved, so it doesn't fail with this.
    await notify(db, { kind: "like", userId: project.userId, actorId: userId, shareId, now }).catch(
      (error: unknown) => console.error("Couldn't notify about a like.", error),
    );
  return "liked";
}

/** Always works, also after the project or the account can't have likes anymore. */
export async function unlike(db: Database, userId: string, shareId: string) {
  await db.delete(projectLike).where(mine(shareId, userId));
}

/** The projects someone liked, newest first. Null when the studio doesn't answer. */
export async function likedProjects(
  db: Database,
  ask: AskShared,
  userId: string,
): Promise<ShownProject[] | null> {
  const rows = await db
    .select({ id: projectLike.shareId })
    .from(projectLike)
    .where(eq(projectLike.userId, userId))
    .orderBy(desc(projectLike.createdAt))
    .limit(MOST_LIKED);
  return shownProjects(
    db,
    ask,
    rows.map((row) => row.id),
  );
}

/** The ones of a list that people can open now, in its order. Null when the studio doesn't answer. */
export async function shownProjects(
  db: Database,
  ask: AskShared,
  ids: string[],
): Promise<ShownProject[] | null> {
  const found = await ask(ids);
  if (!found) return null;
  const [owners, profiles, counts] = await Promise.all([
    ownersOf(
      db,
      found.map((p) => p.userId),
    ),
    profilesShown(
      db,
      found.map((p) => p.userId),
    ),
    likeCounts(db, ids),
  ]);
  const shared = new Map(found.map((project) => [project.id, project]));
  return ids.flatMap((id) => {
    const project = shared.get(id);
    if (!project || !owners.has(project.userId)) return [];
    return {
      id,
      name: project.name,
      maker: project.username,
      profile: profiles.has(project.userId),
      badge: profiles.get(project.userId) ?? null,
      updated: edited(project.updatedAt),
      likes: counts.get(id) ?? 0,
    };
  });
}

/** For Download My Data. */
export async function likedIds(db: Database, userId: string): Promise<string[]> {
  const rows = await db
    .select({ id: projectLike.shareId })
    .from(projectLike)
    .where(eq(projectLike.userId, userId))
    .orderBy(desc(projectLike.createdAt));
  return rows.map((row) => row.id);
}

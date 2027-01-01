import { dayOf, type SharedViews } from "@sprocket/course";
import { and, db, eq, gte, inArray, isNull, ne, or, sql } from "void/db";
import { publicProject, shareDay, sharedProject } from "../../db/schema.ts";
import { ENDED, type Share } from "./shareStore.ts";
import { countsToday } from "./visitors.ts";

// Server only: views of shared projects, as totals for each project and day (ADR 0116).

/** On a day with more views than this in all of Sprocket, one visitor in ten counts as ten. */
export const EXACT_VIEWS = 5000;
const STEP = 10;
const MINUTE = 60 * 1000;

let everyone = { day: 0, at: 0, views: 0 };

/** Kept for a minute, because reading it adds up the day's projects. */
async function stepNow(now: number): Promise<number> {
  const day = dayOf(now);
  if (everyone.day !== day || now - everyone.at > MINUTE) {
    const [row] = await db
      .select({ views: sql<number>`coalesce(sum(${shareDay.views}), 0)` })
      .from(shareDay)
      .where(eq(shareDay.day, day));
    everyone = { day, at: now, views: row?.views ?? 0 };
  }
  return everyone.views < EXACT_VIEWS ? 1 : STEP;
}

/** For tests, which start over with an empty database. */
export const forgetStep = () => void (everyone = { day: 0, at: 0, views: 0 });

/** Counts someone whose browser loaded the project to play it, once a day. */
export async function countView(request: Request, share: Pick<Share, "id">) {
  const now = Date.now();
  const step = await stepNow(now);
  if (!(await countsToday(request, `view:${share.id}`, step))) return;
  await db.batch([
    db
      .update(sharedProject)
      .set({ views: sql`${sharedProject.views} + ${step}` })
      .where(eq(sharedProject.id, share.id)),
    db
      .insert(shareDay)
      .values({ shareId: share.id, day: dayOf(now), views: step })
      .onConflictDoUpdate({
        target: [shareDay.shareId, shareDay.day],
        set: { views: sql`${shareDay.views} + ${step}` },
      }),
  ]);
}

const theirs = (userId: string) =>
  and(
    eq(sharedProject.userId, userId),
    isNull(sharedProject.removedAt),
    or(isNull(sharedProject.removedReason), ne(sharedProject.removedReason, ENDED)),
  );

/** What someone shares now, with the views of each day since `from`. */
export async function viewsOf(userId: string, from: number): Promise<SharedViews[]> {
  const [shares, days] = await Promise.all([
    db
      .select({
        id: sharedProject.id,
        name: sharedProject.name,
        audience: sharedProject.audience,
        number: publicProject.number,
        views: sharedProject.views,
      })
      .from(sharedProject)
      .leftJoin(publicProject, eq(publicProject.shareId, sharedProject.id))
      .where(theirs(userId)),
    db
      .select({ id: shareDay.shareId, day: shareDay.day, views: shareDay.views })
      .from(shareDay)
      .innerJoin(sharedProject, eq(sharedProject.id, shareDay.shareId))
      .where(and(theirs(userId), gte(shareDay.day, from)))
      .orderBy(shareDay.day),
  ]);
  return shares.map(({ id, name, audience, number, views }) => ({
    id,
    name,
    ...(audience === "public" && number !== null && { number }),
    views,
    days: days.flatMap((row) => (row.id === id ? [[row.day, row.views]] : [])),
  }));
}

/** For Download My Data. */
export async function dailyViews(shareIds: string[]) {
  const days = new Map<string, Record<string, number>>();
  // A D1 query takes 100 values at most.
  for (let i = 0; i < shareIds.length; i += 90) {
    const rows = await db
      .select()
      .from(shareDay)
      .where(inArray(shareDay.shareId, shareIds.slice(i, i + 90)))
      .orderBy(shareDay.day);
    for (const { shareId, day, views } of rows) {
      const of = days.get(shareId) ?? {};
      of[new Date(day * 86_400_000).toISOString().slice(0, 10)] = views;
      days.set(shareId, of);
    }
  }
  return days;
}

import { dayOf, type ActivityDays, type SharedViews } from "@sprocket/course";
import { and, gte, inArray, sql } from "void/db";
import { projectLike } from "../../../db/schema.ts";
import type { Series } from "../activity/series.ts";
import { likeCounts } from "./likes.ts";
import type { Database } from "./notify.ts";
import { askStudio } from "./studio.ts";

// Views and likes of what someone shares (ADR 0116). The studio counts the views, and the likes are here.

/** What someone shares with the views of each day since `from`. Null when the studio doesn't answer. */
export type AskViews = (userId: string, from: number) => Promise<SharedViews[] | null>;

export const askViews: AskViews = async (userId, from) => {
  const response = await askStudio(`views/${encodeURIComponent(userId)}?from=${from}`);
  const body = response?.ok
    ? ((await response.json().catch(() => null)) as { projects?: SharedViews[] } | null)
    : null;
  return body?.projects ?? null;
};

export interface ProjectActivity {
  id: string;
  name: string;
  number?: number;
  /** In the days shown. */
  views: number;
  likes: number;
  /** Ever. */
  allViews: number;
  allLikes: number;
}

export interface Activity {
  days: ActivityDays;
  /** The first day shown (`dayOf`). */
  first: number;
  views: Series;
  /** Null for someone whose projects can't have likes. */
  likes: Series | null;
  projects: ProjectActivity[];
}

const LIKE_DAY = sql<number>`${projectLike.createdAt} / 86400000`;
/** A D1 query takes 100 values at most. */
const AT_ONCE = 90;

async function likesOf(db: Database, ids: string[], from: number) {
  const days: { id: string; day: number; likes: number }[] = [];
  const all = new Map<string, number>();
  for (let i = 0; i < ids.length; i += AT_ONCE) {
    const some = ids.slice(i, i + AT_ONCE);
    const [rows, counts] = await Promise.all([
      db
        .select({ id: projectLike.shareId, day: LIKE_DAY, likes: sql<number>`count(*)` })
        .from(projectLike)
        .where(
          and(
            inArray(projectLike.shareId, some),
            gte(projectLike.createdAt, new Date(from * 86_400_000)),
          ),
        )
        .groupBy(projectLike.shareId, LIKE_DAY),
      likeCounts(db, some),
    ]);
    days.push(...rows);
    for (const [id, likes] of counts) all.set(id, likes);
  }
  return { days, all };
}

/** A total for each day shown, and one for all of the days before them. */
function seriesOf(counts: { day: number; count: number }[], first: number, days: number): Series {
  const each = Array<number>(days).fill(0);
  let before = 0;
  for (const { day, count } of counts) {
    if (day < first) before += count;
    else if (day - first < days) each[day - first]! += count;
  }
  return { days: each, total: each.reduce((sum, n) => sum + n, 0), before };
}

export async function activityOf(
  db: Database,
  ask: AskViews,
  { userId, likes: canBeLiked }: { userId: string; likes: boolean },
  days: ActivityDays,
  now = Date.now(),
): Promise<Activity | null> {
  const first = dayOf(now) - days + 1;
  const from = first - days;
  const shares = await ask(userId, from);
  if (!shares) return null;
  const likes = canBeLiked
    ? await likesOf(
        db,
        shares.map(({ id }) => id),
        from,
      )
    : { days: [], all: new Map<string, number>() };
  const shown = (counts: [day: number, count: number][]) =>
    counts.reduce((sum, [day, count]) => (day >= first ? sum + count : sum), 0);
  return {
    days,
    first,
    views: seriesOf(
      shares.flatMap((share) => share.days.map(([day, count]) => ({ day, count }))),
      first,
      days,
    ),
    likes: canBeLiked
      ? seriesOf(
          likes.days.map(({ day, likes }) => ({ day, count: likes })),
          first,
          days,
        )
      : null,
    projects: shares.map((share) => ({
      id: share.id,
      name: share.name,
      number: share.number,
      views: shown(share.days),
      likes: shown(
        likes.days.flatMap(({ id, day, likes }) => (id === share.id ? [[day, likes]] : [])),
      ),
      allViews: share.views,
      allLikes: likes.all.get(share.id) ?? 0,
    })),
  };
}

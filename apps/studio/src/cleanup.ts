import { and, eq, gte, inArray, like, lt, or, sql, type db } from "void/db";
import type { SQLiteColumn, SQLiteTable } from "void/schema-d1";
import { rateLimit, shareDay, shareReport, sharingBan } from "../db/schema.ts";
import { dayOf } from "@sprocket/course";
import { dropLoose, type Files } from "./cloud/files.ts";
import { purgeOld } from "./cloud/trash.ts";
import { SEEN } from "./cloud/seen.ts";

// What the studio's daily job deletes (ADR 0084). Of projects, only what someone deleted 30 days ago
// (ADR 0107), and never lessons, progress, or lessons' projects (ADR 0118).

type Database = Pick<typeof db, "batch" | "delete" | "insert" | "select">;

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
export const REPORT_DAYS = 365;
/** Activity shows 90 days and the 90 before them (ADR 0116). A project's own total stays. */
export const VIEW_DAYS = 365;
export const BATCH = 500;
/** A bigger backlog waits for the next day, so one run stays inside D1's limits. */
export const ROUNDS = 10;
const FILE_ROUNDS = 40;
/** After every key that starts with `SEEN`. */
const SEEN_END = SEEN.replace(":", ";");
/** A window in `rate_limit` is an hour's number or a month's. Only an hour's is this big. */
const AN_HOUR_WINDOW = 100_000;

async function inBatches(once: () => Promise<number>): Promise<number> {
  let total = 0;
  for (let round = 0; round < ROUNDS; round++) {
    const deleted = await once();
    total += deleted;
    if (deleted < BATCH) break;
  }
  return total;
}

/** Files go in smaller parts, and each round asks the storage once. */
async function untilNone(once: () => Promise<number>): Promise<number> {
  let total = 0;
  for (let round = 0; round < FILE_ROUNDS; round++) {
    const deleted = await once();
    if (!deleted) break;
    total += deleted;
  }
  return total;
}

export function studioCleanup(
  db: Database,
  now: number,
  files: Files,
): Record<string, () => Promise<number>> {
  const drop = (table: SQLiteTable, id: SQLiteColumn, where: ReturnType<typeof or>) =>
    inBatches(async () => {
      const some = db.select({ id }).from(table).where(where).orderBy(id).limit(BATCH);
      const gone = await db.delete(table).where(inArray(id, some)).returning({ id });
      return gone.length;
    });

  const date = new Date(now);
  const month = date.getUTCFullYear() * 12 + date.getUTCMonth();
  const overRateLimit = or(
    and(gte(rateLimit.window, AN_HOUR_WINDOW), lt(rateLimit.window, Math.floor(now / HOUR) - 24)),
    // This month's counts guard the free tier (`cloud/budget.ts`), so only earlier months go.
    and(
      or(inArray(rateLimit.key, ["r2:read", "r2:write", "match"]), like(rateLimit.key, "match:%")),
      lt(rateLimit.window, month),
    ),
  );

  return {
    rateLimits: () => drop(rateLimit, rateLimit.key, overRateLimit),
    // All of them, so none is older than a day. More than `drop` takes, because a day can have many.
    seenVisitors: () =>
      untilNone(async () => {
        const some = db
          .select({ key: rateLimit.key })
          .from(rateLimit)
          .where(and(gte(rateLimit.key, SEEN), lt(rateLimit.key, SEEN_END)))
          .limit(BATCH);
        const gone = await db
          .delete(rateLimit)
          .where(inArray(rateLimit.key, some))
          .returning({ key: rateLimit.key });
        return gone.length;
      }),
    viewDays: () =>
      inBatches(async () => {
        const old = lt(shareDay.day, dayOf(now) - VIEW_DAYS);
        const some = db
          .select({ rowid: sql`rowid` })
          .from(shareDay)
          .where(old)
          .limit(BATCH);
        const gone = await db
          .delete(shareDay)
          .where(sql`rowid in ${some}`)
          .returning({ day: shareDay.day });
        return gone.length;
      }),
    shareReports: () =>
      drop(
        shareReport,
        shareReport.id,
        // One with a kept version is about a project that was taken down, and goes with it.
        and(
          eq(shareReport.kept, false),
          lt(shareReport.resolvedAt, new Date(now - REPORT_DAYS * DAY)),
        ),
      ),
    sharingBans: () => drop(sharingBan, sharingBan.userId, lt(sharingBan.until, date)),
    trash: () => untilNone(() => purgeOld(db, files, now)),
    looseFiles: () => untilNone(() => dropLoose(db, files, now)),
  };
}

/** Each step runs even when another fails. Only names and counts are logged. */
export async function runSteps(steps: Record<string, () => Promise<number>>) {
  const counts: Record<string, number> = {};
  const failed: string[] = [];
  for (const [name, step] of Object.entries(steps)) {
    try {
      counts[name] = await step();
    } catch (error) {
      failed.push(name);
      // The cause is the database's own message; the outer one repeats the query's values.
      console.error(`Daily job: ${name} failed.`, (error as Error).cause ?? error);
    }
  }
  console.log("Daily job:", JSON.stringify(counts));
  if (failed.length) throw new Error(`Daily job failed: ${failed.join(", ")}.`);
  return counts;
}

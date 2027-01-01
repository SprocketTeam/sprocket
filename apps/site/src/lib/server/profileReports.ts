import { and, desc, eq, sql } from "void/db";
import { profileReport, user } from "../../../db/schema.ts";
import { COMMENT_LIMITS, isCommentReason } from "../comments/comments.ts";
import { readProfile } from "../profile/profile.ts";
import { alertLevel, countToday, SMALL_ALERTS_PER_DAY } from "./comments.ts";
import { find, mayMeet, takeTurn } from "./follows.ts";
import type { Database } from "./notify.ts";
import { among } from "./orgAccess.ts";
import { parsedProfile, publicName } from "./publicName.ts";
import type { ProfileAlert } from "./staffAlert.ts";

// Reports of profiles. They only reach staff, and never hide one.

export interface ReportWorld {
  db: Database;
  tellStaff: (alert: ProfileAlert) => Promise<unknown>;
  now?: number;
}

const GONE = "There's no profile here.";

const shown = {
  id: user.id,
  username: user.username,
  name: user.name,
  ageGroup: user.ageGroup,
  profile: user.profile,
  badge: user.badge,
};

/** What a profile says to other people. */
const saidBy = (row: {
  id: string;
  username: string | null;
  name: string;
  ageGroup: string | null;
  profile: string | null;
  badge: string | null;
}) => ({
  username: row.username ?? "",
  name: publicName(row) ?? "",
  bio: row.ageGroup === "teen" ? "" : readProfile(parsedProfile(row.profile)).bio,
});

/** Returns the problem, if there is one. */
export async function reportProfile(
  { db, tellStaff, now = Date.now() }: ReportWorld,
  me: string,
  username: string,
  reason: unknown,
): Promise<string | undefined> {
  if (!isCommentReason(reason)) return "Pick a reason.";
  if (!(await mayMeet(db, me, now))) return "Your account can't do this.";
  const id = await find(db, me, username, now);
  const [row] = id ? await db.select(shown).from(user).where(eq(user.id, id)) : [];
  if (!row) return GONE;
  // The same count as for comments.
  if (!(await takeTurn(db, me, "report", COMMENT_LIMITS.reportsPerDay, now)))
    return "You've sent a lot of reports today. Try again tomorrow.";
  const added = await db
    .insert(profileReport)
    .values({ userId: row.id, reporterId: me, reason, ...saidBy(row), createdAt: new Date(now) })
    .onConflictDoNothing()
    .returning({ id: profileReport.userId });
  if (!added.length) return;
  const open = await db
    .select({ reason: profileReport.reason })
    .from(profileReport)
    .where(eq(profileReport.userId, row.id));
  const level = alertLevel(
    open.map((report) => report.reason),
    reason,
  );
  if (!level) return;
  if (level === "new" && !(await countToday(db, "profile-alerts", SMALL_ALERTS_PER_DAY, now)))
    return;
  // The report counts even when no email goes out.
  await tellStaff({ level, reason }).catch((error: unknown) =>
    console.error("Couldn't tell staff about a profile.", error),
  );
}

export async function hasReported(db: Pick<Database, "select">, me: string, userId: string) {
  const rows = await db
    .select({ id: profileReport.userId })
    .from(profileReport)
    .where(and(eq(profileReport.userId, userId), eq(profileReport.reporterId, me)));
  return rows.length > 0;
}

const MOST_REPORTED = 50;

/** For staff: the profiles with reports, newest first. `said` is what one said when that isn't what it says now. */
export async function reportedProfiles(db: Pick<Database, "select">) {
  const latest = sql`max(${profileReport.createdAt})`;
  const people = await db
    .select(shown)
    .from(profileReport)
    .innerJoin(user, eq(user.id, profileReport.userId))
    .groupBy(user.id)
    .orderBy(desc(latest), user.id)
    .limit(MOST_REPORTED);
  if (!people.length) return [];
  const reports = await db
    .select()
    .from(profileReport)
    .where(
      among(
        profileReport.userId,
        people.map(({ id }) => id),
      ),
    )
    .orderBy(desc(profileReport.createdAt));
  return people.map((row) => {
    const now = saidBy(row);
    return {
      userId: row.id,
      ...now,
      reports: reports
        .filter((report) => report.userId === row.id)
        .map(({ reason, username, name, bio, createdAt }) => ({
          reason,
          at: createdAt.getTime(),
          said:
            username === now.username && name === now.name && bio === now.bio
              ? null
              : { username, name, bio },
        })),
    };
  });
}

/** Staff looked. Someone can report it again after this. */
export async function dismissProfile(db: Pick<Database, "delete">, userId: string) {
  await db.delete(profileReport).where(eq(profileReport.userId, userId));
}

/** For Download My Data: what this account sent. */
export async function sentReports(db: Pick<Database, "select">, userId: string) {
  const rows = await db
    .select({
      username: profileReport.username,
      reason: profileReport.reason,
      createdAt: profileReport.createdAt,
    })
    .from(profileReport)
    .where(eq(profileReport.reporterId, userId))
    .orderBy(desc(profileReport.createdAt));
  return rows;
}

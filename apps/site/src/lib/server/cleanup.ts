import { and, eq, inArray, lt, not, or, sql, type db } from "void/db";
import type { SQLiteColumn, SQLiteTable } from "void/schema-d1";
import {
  aiDay,
  ban,
  bannedIdentity,
  childRequest,
  invitation,
  mailDay,
  notification,
  oauthAccessToken,
  oauthClientAssertion,
  oauthRefreshToken,
  parentLink,
  presence,
  projectView,
  session,
  teamInvite,
  verification,
  waitlist,
} from "../../../db/schema.ts";
import { isLive } from "./parentLinkState.ts";
import { INVITE_DAYS } from "./signUpRoom.ts";

// What the site's daily job deletes (ADR 0084). The Privacy Policy says the same times.

type Database = Pick<typeof db, "delete" | "select">;

const DAY = 24 * 60 * 60 * 1000;
export const MAIL_DAYS = 30;
/** After an invitation runs out. */
export const INVITE_GRACE_DAYS = 7;
export const NOTIFICATION_DAYS = 90;
export const TEAM_INVITE_DAYS = 30;
/** After an organization's invitation runs out. */
export const ORG_INVITE_DAYS = 30;
export const BAN_DAYS = 365;
/** After someone last opened the project. */
export const VIEW_DAYS = 365;
export const BATCH = 500;
/** A bigger backlog waits for the next day, so one run stays inside D1's limits. */
export const ROUNDS = 10;

async function inBatches(once: () => Promise<number>): Promise<number> {
  let total = 0;
  for (let round = 0; round < ROUNDS; round++) {
    const deleted = await once();
    total += deleted;
    if (deleted < BATCH) break;
  }
  return total;
}

export function siteCleanup(db: Database, now: number): Record<string, () => Promise<number>> {
  const before = (days: number) => new Date(now - days * DAY);
  const first = (table: SQLiteTable, id: SQLiteColumn, where: ReturnType<typeof or>) =>
    db.select({ id }).from(table).where(where).orderBy(id).limit(BATCH);
  const drop = (table: SQLiteTable, id: SQLiteColumn, where: ReturnType<typeof or>) =>
    inBatches(async () => {
      const gone = await db
        .delete(table)
        .where(inArray(id, first(table, id, where)))
        .returning({ id });
      return gone.length;
    });

  /** For a key of two columns: SQLite's own number for a row is one. */
  const dropRows = (table: SQLiteTable, some: SQLiteColumn, where: ReturnType<typeof or>) =>
    inBatches(async () => {
      const old = db
        .select({ row: sql`rowid`.as("row") })
        .from(table)
        .where(where)
        .limit(BATCH);
      const gone = await db
        .delete(table)
        .where(sql`${table}.rowid in ${old}`)
        .returning({ some });
      return gone.length;
    });

  const oldBan = or(
    and(
      eq(ban.kind, "sharing"),
      or(lt(ban.until, before(BAN_DAYS)), lt(ban.liftedAt, before(BAN_DAYS))),
    ),
    and(eq(ban.kind, "account"), lt(ban.liftedAt, before(BAN_DAYS))),
  );

  return {
    sessions: () => drop(session, session.id, lt(session.expiresAt, before(0))),
    verifications: () => drop(verification, verification.id, lt(verification.expiresAt, before(0))),
    childRequests: () => drop(childRequest, childRequest.id, lt(childRequest.expiresAt, before(0))),
    parentLinks: () => drop(parentLink, parentLink.id, not(isLive(db, now))),
    mailDays: () =>
      drop(mailDay, mailDay.day, lt(mailDay.day, before(MAIL_DAYS).toISOString().slice(0, 10))),
    // A row for each day, and one for each account that had a check that day.
    aiDays: () => drop(aiDay, aiDay.day, lt(aiDay.day, before(2).toISOString().slice(0, 10))),
    notifications: () =>
      drop(notification, notification.id, lt(notification.createdAt, before(NOTIFICATION_DAYS))),
    teamInvites: () =>
      dropRows(teamInvite, teamInvite.teamId, lt(teamInvite.createdAt, before(TEAM_INVITE_DAYS))),
    projectViews: () =>
      dropRows(projectView, projectView.shareId, lt(projectView.viewedAt, before(VIEW_DAYS))),
    // Answered or not: it has someone's email.
    organizationInvites: () =>
      drop(invitation, invitation.id, lt(invitation.expiresAt, before(ORG_INVITE_DAYS))),
    // Someone's choice to appear offline stays.
    presence: () =>
      drop(
        presence,
        presence.userId,
        and(eq(presence.offline, false), lt(presence.seenAt, before(1))),
      ),
    waitlist: () =>
      drop(waitlist, waitlist.id, lt(waitlist.invitedAt, before(INVITE_DAYS + INVITE_GRACE_DAYS))),
    bans: () =>
      inBatches(async () => {
        // Not left to the cascade: it only runs where foreign keys are on.
        await db
          .delete(bannedIdentity)
          .where(inArray(bannedIdentity.banId, first(ban, ban.id, oldBan)));
        const gone = await db
          .delete(ban)
          .where(inArray(ban.id, first(ban, ban.id, oldBan)))
          .returning({ id: ban.id });
        return gone.length;
      }),
    // Access tokens first: deleting a refresh token takes its access tokens with it.
    accessTokens: () =>
      drop(oauthAccessToken, oauthAccessToken.id, lt(oauthAccessToken.expiresAt, before(0))),
    refreshTokens: () =>
      drop(oauthRefreshToken, oauthRefreshToken.id, lt(oauthRefreshToken.expiresAt, before(0))),
    clientAssertions: () =>
      drop(
        oauthClientAssertion,
        oauthClientAssertion.id,
        lt(oauthClientAssertion.expiresAt, before(0)),
      ),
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

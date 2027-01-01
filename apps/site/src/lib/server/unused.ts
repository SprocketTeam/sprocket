import { and, asc, eq, isNotNull, isNull, lt, lte, or, sql, type db } from "void/db";
import { ban, unusedAccount, user } from "../../../db/schema.ts";
import { UNUSED_YEARS, WARN_DAYS } from "../account/unused.ts";
import type { Mail } from "./email.ts";

// Deleting an account that its owner stopped using, only if they asked for it (ADR 0092).

type Database = Pick<typeof db, "delete" | "insert" | "select" | "update">;

const DAY = 24 * 60 * 60 * 1000;
/** Most of a day's emails stay free for passwords. */
export const WARNINGS_A_DAY = 25;
export const DELETIONS_A_DAY = 25;

/** Someone who opened Sprocket now keeps their account. Nothing is kept for accounts that didn't ask. */
export async function markUsed(db: Database, userId: string, now = Date.now()) {
  await db
    .update(unusedAccount)
    .set({ usedAt: new Date(now), warnedAt: null })
    .where(
      and(
        eq(unusedAccount.userId, userId),
        or(lt(unusedAccount.usedAt, new Date(now - DAY)), isNotNull(unusedAccount.warnedAt)),
      ),
    );
}

export async function unusedYearsOf(db: Database, userId: string): Promise<number | null> {
  const [row] = await db
    .select({ years: unusedAccount.years })
    .from(unusedAccount)
    .where(eq(unusedAccount.userId, userId));
  return row?.years ?? null;
}

/** For Download My Data. */
export async function unusedData(db: Database, userId: string) {
  const [row] = await db.select().from(unusedAccount).where(eq(unusedAccount.userId, userId));
  return row ? { years: row.years, lastUsed: row.usedAt.toISOString() } : null;
}

export type Saved = "done" | "child" | "email";

/** Null turns it off, and forgets when they were last here. */
export async function setUnusedYears(
  db: Database,
  userId: string,
  years: number | null,
  now = Date.now(),
): Promise<Saved> {
  if (years === null) {
    await db.delete(unusedAccount).where(eq(unusedAccount.userId, userId));
    return "done";
  }
  const [row] = await db
    .select({ ageGroup: user.ageGroup, verified: user.emailVerified })
    .from(user)
    .where(eq(user.id, userId));
  // A parent decides about a child's account, which has no email of its own.
  if (!row || row.ageGroup === "child") return "child";
  if (!row.verified) return "email";
  const set = { years, usedAt: new Date(now), warnedAt: null };
  await db
    .insert(unusedAccount)
    .values({ userId, ...set })
    .onConflictDoUpdate({ target: unusedAccount.userId, set });
  return "done";
}

function yearsBefore(now: number, years: number) {
  const date = new Date(now);
  date.setUTCFullYear(date.getUTCFullYear() - years);
  return date;
}

/** Unused for as many years as each account chose, at that time. */
const unusedAt = (time: number) =>
  or(
    ...UNUSED_YEARS.map((years) =>
      and(eq(unusedAccount.years, years), lte(unusedAccount.usedAt, yearsBefore(time, years))),
    ),
  );

/** They can't open Sprocket, so not opening it says nothing. */
const banned = (now: number) => sql`exists (select 1 from ${ban} where ${ban.userId} = ${user.id}
  and ${ban.kind} = 'account' and ${ban.liftedAt} is null
  and (${ban.until} is null or ${ban.until} > ${now}))`;

export interface UnusedWorld {
  db: Database;
  send: (mail: Mail) => Promise<void>;
  /** Deletes what the studio keeps. False when it didn't. */
  forget: (userId: string) => Promise<boolean>;
  origin: string;
  now?: number;
}

const long = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

export async function warnUnused({ db, send, origin, now = Date.now() }: UnusedWorld) {
  const soon = now + WARN_DAYS * DAY;
  const rows = await db
    .select({ id: user.id, email: user.email, username: user.username, years: unusedAccount.years })
    .from(unusedAccount)
    .innerJoin(user, eq(user.id, unusedAccount.userId))
    .where(
      and(
        isNull(unusedAccount.warnedAt),
        eq(user.emailVerified, true),
        unusedAt(soon),
        sql`not ${banned(now)}`,
      ),
    )
    .orderBy(asc(unusedAccount.usedAt))
    .limit(WARNINGS_A_DAY);
  let sent = 0;
  for (const { id, email, username, years } of rows) {
    try {
      await send({
        kind: "notice",
        to: email,
        subject: `Your Sprocket account will be deleted on ${long.format(soon)}`,
        text: `You asked us to delete your account${username ? `, @${username},` : ""} if you don't use it for ${years === 1 ? "a year" : `${years} years`}.

To keep it, sign in before ${long.format(soon)}:
${origin}/signin

If you do nothing, we delete the account, your lesson progress, your projects in Sprocket Cloud, and the teams you own. This can't be undone.`,
      });
    } catch (error) {
      console.error("Couldn't email someone about their unused account.", error);
      break;
    }
    // Only if they didn't come back meanwhile.
    await db
      .update(unusedAccount)
      .set({ warnedAt: new Date(now) })
      .where(and(eq(unusedAccount.userId, id), unusedAt(soon)));
    sent++;
  }
  return sent;
}

export async function deleteUnused({ db, forget, now = Date.now() }: UnusedWorld) {
  const due = and(
    lte(unusedAccount.warnedAt, new Date(now - WARN_DAYS * DAY)),
    unusedAt(now),
    sql`not ${banned(now)}`,
  );
  const dueNow = (id?: string) =>
    db
      .select({ id: user.id })
      .from(unusedAccount)
      .innerJoin(user, eq(user.id, unusedAccount.userId))
      .where(and(due, id === undefined ? undefined : eq(user.id, id)))
      .orderBy(asc(unusedAccount.usedAt))
      .limit(DELETIONS_A_DAY);
  let deleted = 0;
  for (const { id } of await dueNow()) {
    // Each one takes a while, and they can come back until their turn.
    if (!(await dueNow(id)).length) continue;
    if (!(await forget(id))) {
      console.error("The studio didn't delete an unused account's data.");
      continue;
    }
    await db.delete(user).where(eq(user.id, id));
    deleted++;
  }
  return deleted;
}

import { and, eq, gt, inArray, isNull, lte, ne, or, sql, type db } from "void/db";
import type { SQLiteColumn } from "void/schema-d1";
import { ban, managedAccount, parentLink, user } from "../../../db/schema.ts";
import { thisMonth } from "./age.ts";

// Apart from `parentLinks.ts`, because the daily job is built without what that file needs.

type Database = Pick<typeof db, "select">;

/** Someone banned, or whose account an organization manages. */
export const isOff = (db: Database, person: SQLiteColumn, now: number) =>
  or(
    inArray(
      person,
      db
        .select({ id: managedAccount.userId })
        .from(managedAccount)
        .where(isNull(managedAccount.personalAt)),
    ),
    inArray(
      person,
      db
        .select({ id: ban.userId })
        .from(ban)
        .where(
          and(
            eq(ban.kind, "account"),
            isNull(ban.liftedAt),
            or(isNull(ban.until), gt(ban.until, new Date(now))),
          ),
        ),
    ),
  );

const notInGroup = (db: Database, person: SQLiteColumn, group: "teen" | "adult", now: number) =>
  inArray(
    person,
    db
      .select({ id: user.id })
      .from(user)
      .where(
        or(
          isNull(user.ageGroup),
          ne(user.ageGroup, group),
          group === "teen" ? lte(user.adultFrom, thisMonth(new Date(now))) : undefined,
        ),
      ),
  );

/**
 * Whether a link, or a request for one, still counts. Every query about one asks this, so it ends at
 * once when the teen turns 18, and the daily job only deletes what's left.
 */
export const isLive = (db: Database, now: number) =>
  // `parentId` and `expiresAt` can be null, and so can a comparison with one.
  sql`coalesce(${or(
    lte(parentLink.expiresAt, new Date(now)),
    notInGroup(db, parentLink.userId, "teen", now),
    isOff(db, parentLink.userId, now),
    notInGroup(db, parentLink.parentId, "adult", now),
    isOff(db, parentLink.parentId, now),
  )}, 0) = 0`;

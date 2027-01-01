import { and, eq, exists, inArray, isNull, lte, ne, notExists, or, sql } from "void/db";
import { alias } from "void/schema-d1";
import { follow, member, organization, presence, user } from "../../../db/schema.ts";
import { notBanned, seenLately, takeTurn, visible, type Outcome } from "./follows.ts";
import type { Database } from "./notify.ts";

// Online status (ADR 0088).

/** Shorter than the time between two checks of an open page, and with it still under `ONLINE_FOR`. */
export const WRITE_EVERY = 3 * 60 * 1000;
export const SWITCHES_A_DAY = 50;

const one = { one: sql`1` };
const yes = (condition: ReturnType<typeof and>) =>
  sql<number>`(${condition ?? sql`0`})`.mapWith(Boolean);

/** In an approved organization. `strict` for only the ones whose members can't appear offline to its admins. */
const watched = (db: Database, userId: string, strict = false) =>
  exists(
    db
      .select(one)
      .from(member)
      .innerJoin(organization, eq(organization.id, member.organizationId))
      .where(
        and(
          eq(member.userId, userId),
          eq(organization.status, "approved"),
          strict ? eq(organization.offlineAllowed, false) : undefined,
        ),
      ),
  );

/**
 * Saves that someone is here, at most once in `WRITE_EVERY`. Nothing is kept for a child, or for
 * anyone whose dot nobody could see.
 */
export async function markSeen(db: Database, userId: string, now = Date.now()) {
  const [row] = await db
    .select({
      seenAt: presence.seenAt,
      offline: presence.offline,
      watched: yes(watched(db, userId)),
      strict: yes(watched(db, userId, true)),
      followsSomeone: yes(
        and(
          visible(db, now),
          exists(db.select(one).from(follow).where(eq(follow.followerId, userId))),
        ),
      ),
    })
    .from(user)
    .leftJoin(presence, eq(presence.userId, user.id))
    .where(
      and(eq(user.id, userId), sql`${user.ageGroup} is not 'child'`, notBanned(db, now, user.id)),
    );
  if (!row) return;
  const needed = row.offline ? row.strict : row.watched || row.followsSomeone;
  if (!needed) {
    if (row.seenAt)
      await db.update(presence).set({ seenAt: null }).where(eq(presence.userId, userId));
    return;
  }
  if (row.seenAt && now - row.seenAt.getTime() < WRITE_EVERY) return;
  await db
    .insert(presence)
    .values({ userId, seenAt: new Date(now) })
    .onConflictDoUpdate({
      target: presence.userId,
      set: { seenAt: new Date(now) },
      setWhere: or(isNull(presence.seenAt), lte(presence.seenAt, new Date(now - WRITE_EVERY))),
    });
}

/** What Account shows: the choice, and which organizations' admins can see them. Null for a child. */
export async function presenceOf(db: Database, userId: string) {
  const [row] = await db
    .select({ offline: presence.offline })
    .from(user)
    .leftJoin(presence, eq(presence.userId, user.id))
    .where(and(eq(user.id, userId), sql`${user.ageGroup} is not 'child'`));
  if (!row) return null;
  const organizations = await db
    .select({ name: organization.name, offlineAllowed: organization.offlineAllowed })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(and(eq(member.userId, userId), eq(organization.status, "approved")))
    .orderBy(organization.name);
  return { offline: !!row.offline, organizations };
}

/** For Download My Data. */
export async function presenceData(db: Database, userId: string) {
  const [row] = await db.select().from(presence).where(eq(presence.userId, userId));
  return { appearsOffline: !!row?.offline, lastHere: row?.seenAt?.toISOString() ?? null };
}

export async function setOffline(
  db: Database,
  userId: string,
  offline: boolean,
  now = Date.now(),
): Promise<Outcome> {
  const current = await presenceOf(db, userId);
  if (!current) return "refused";
  if (current.offline === offline) return "done";
  if (!(await takeTurn(db, userId, "offline", SWITCHES_A_DAY, now))) return "limit";
  const keep = !offline || current.organizations.some((org) => !org.offlineAllowed);
  const set = { offline, ...(!keep && { seenAt: null }) };
  await db
    .insert(presence)
    .values({ userId, ...set })
    .onConflictDoUpdate({ target: presence.userId, set });
  return "done";
}

const viewer = alias(member, "viewer");

/** Whether they're an owner or admin of this approved organization. */
const runs = (db: Database, organizationId: string, userId: string) =>
  exists(
    db
      .select(one)
      .from(viewer)
      .where(
        and(
          eq(viewer.organizationId, organizationId),
          eq(viewer.userId, userId),
          inArray(viewer.role, ["owner", "admin"]),
        ),
      ),
  );

/** User ids of who is online in an organization, for its owners and admins. Empty for anyone else. */
export async function onlineIn(
  db: Database,
  organizationId: string,
  viewerId: string,
  now = Date.now(),
): Promise<string[]> {
  const rows = await db
    .select({ id: user.id })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .innerJoin(user, eq(user.id, member.userId))
    .innerJoin(presence, eq(presence.userId, user.id))
    .where(
      and(
        eq(member.organizationId, organizationId),
        eq(organization.status, "approved"),
        ne(user.id, viewerId),
        sql`${user.ageGroup} is not 'child'`,
        notBanned(db, now, user.id),
        or(eq(presence.offline, false), eq(organization.offlineAllowed, false)),
        seenLately(now),
        runs(db, organizationId, viewerId),
      ),
    );
  return rows.map((row) => row.id);
}

/** Null for anyone who doesn't run the organization. */
export async function offlineAllowedIn(db: Database, organizationId: string, viewerId: string) {
  const [row] = await db
    .select({ allowed: organization.offlineAllowed })
    .from(organization)
    .where(and(eq(organization.id, organizationId), runs(db, organizationId, viewerId)));
  return row?.allowed ?? null;
}

export async function setOfflineAllowed(
  db: Database,
  organizationId: string,
  viewerId: string,
  allowed: boolean,
  now = Date.now(),
): Promise<Outcome> {
  const before = await offlineAllowedIn(db, organizationId, viewerId);
  if (before === null) return "missing";
  if (before === allowed) return "done";
  if (!(await takeTurn(db, viewerId, "offline-rule", SWITCHES_A_DAY, now))) return "limit";
  await db
    .update(organization)
    .set({ offlineAllowed: allowed })
    .where(eq(organization.id, organizationId));
  // Nobody needs to know when these people were here anymore.
  if (allowed)
    await db
      .update(presence)
      .set({ seenAt: null })
      .where(
        and(
          eq(presence.offline, true),
          inArray(
            presence.userId,
            db
              .select({ id: member.userId })
              .from(member)
              .where(eq(member.organizationId, organizationId)),
          ),
          notExists(
            db
              .select(one)
              .from(viewer)
              .innerJoin(organization, eq(organization.id, viewer.organizationId))
              .where(
                and(
                  eq(viewer.userId, presence.userId),
                  eq(organization.status, "approved"),
                  eq(organization.offlineAllowed, false),
                ),
              ),
          ),
        ),
      );
  return "done";
}

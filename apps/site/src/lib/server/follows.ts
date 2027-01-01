import { and, count, desc, eq, exists, gt, isNotNull, isNull, notExists, or, sql } from "void/db";
import { sameUsername } from "../account/username.ts";
import { alias, type SQLiteColumn } from "void/schema-d1";
import {
  aiDay,
  ban,
  block,
  follow,
  managedAccount,
  member,
  organization,
  presence,
  user,
} from "../../../db/schema.ts";
import { readBadge, type Badge } from "@sprocket/ui/lib/badges";
import { readProfile, type ProfileColor } from "../profile/profile.ts";
import { notify, type Database } from "./notify.ts";

// Following and blocking (ADR 0088). Everything takes the database first, so tests run it in Node.

export const PAGE = 50;
export const FOLLOWS_A_DAY = 200;
export const MOST_FOLLOWS = 1000;
export const BLOCKS_A_DAY = 200;
export const MOST_BLOCKS = 500;
/** Someone counts as online for this long after they were last here. */
export const ONLINE_FOR = 5 * 60 * 1000;

type SQL = ReturnType<typeof sql>;
type Id = SQLiteColumn | SQL | string;
const one = { one: sql`1` };
const me = alias(user, "me");
type Person = typeof user | typeof me;

export const notBanned = (db: Database, now: number, id: Id) =>
  notExists(
    db
      .select(one)
      .from(ban)
      .where(
        and(
          eq(ban.userId, id),
          eq(ban.kind, "account"),
          isNull(ban.liftedAt),
          or(isNull(ban.until), gt(ban.until, new Date(now))),
        ),
      ),
  );

/** The same rule as `meets` in `standing.ts`, for a whole list at once. A test compares the two. */
export const meets = (db: Database, now: number, who: Person = user) =>
  and(
    isNotNull(who.username),
    sql`${who.ageGroup} is not 'child'`,
    notExists(
      db
        .select(one)
        .from(member)
        .innerJoin(organization, eq(organization.id, member.organizationId))
        .where(
          and(
            eq(member.userId, who.id),
            eq(member.role, "member"),
            eq(organization.status, "approved"),
          ),
        ),
    ),
    // They left an organization, and the account isn't personal yet (ADR 0109).
    notExists(
      db
        .select(one)
        .from(managedAccount)
        .where(
          and(
            eq(managedAccount.userId, who.id),
            isNotNull(managedAccount.leftAt),
            isNull(managedAccount.personalAt),
          ),
        ),
    ),
    notBanned(db, now, who.id),
  );

/** Whether other people can see their profile. The same rule as `isShown`. */
export const visible = (db: Database, now: number, who: Person = user) =>
  and(
    meets(db, now, who),
    sql`coalesce(case when json_valid(${who.profile}) then json_extract(${who.profile}, '$.shown') end, ${who.ageGroup} is not 'teen')`,
  );

const follows = (db: Database, follower: Id, followed: Id) =>
  exists(
    db
      .select(one)
      .from(follow)
      .where(and(eq(follow.followerId, follower), eq(follow.followedId, followed))),
  );

const blocks = (db: Database, by: Id, blocked: Id) =>
  db
    .select(one)
    .from(block)
    .where(and(eq(block.userId, by), eq(block.blockedId, blocked)));

/** Neither one blocked the other. */
export const notBlocked = (db: Database, viewer: string, who: Id = user.id) =>
  and(notExists(blocks(db, viewer, who)), notExists(blocks(db, who, viewer)));

/** They follow each other, and each could open the other's profile. */
const friends = (db: Database, viewer: string, now: number) =>
  and(
    follows(db, viewer, user.id),
    follows(db, user.id, viewer),
    visible(db, now),
    exists(
      db
        .select(one)
        .from(me)
        .where(and(eq(me.id, viewer), visible(db, now, me))),
    ),
    notBlocked(db, viewer),
  );

export const seenLately = (now: number) => gt(presence.seenAt, new Date(now - ONLINE_FOR));

const online = (db: Database, now: number) =>
  exists(
    db
      .select(one)
      .from(presence)
      .where(and(eq(presence.userId, user.id), eq(presence.offline, false), seenLately(now))),
  );

const yes = (condition: SQL | undefined) => sql<number>`(${condition ?? sql`0`})`.mapWith(Boolean);

export function colorOf(profile: string | null): ProfileColor {
  try {
    return readProfile(JSON.parse(profile ?? "null")).color;
  } catch {
    return "gray";
  }
}

export async function mayMeet(db: Database, userId: string, now = Date.now()) {
  const rows = await db
    .select(one)
    .from(user)
    .where(and(eq(user.id, userId), meets(db, now)));
  return rows.length > 0;
}

/** Someone the viewer may follow or block, or nothing, which never says why. */
export async function find(db: Database, viewer: string, username: string, now: number) {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(
      and(eq(user.username, username), visible(db, now), notExists(blocks(db, user.id, viewer))),
    );
  return row && row.id !== viewer ? row.id : undefined;
}

/** Counts one more today, unless that would pass the limit. A refusal writes nothing. */
export async function takeTurn(
  db: Database,
  userId: string,
  what: string,
  limit: number,
  now: number,
) {
  const day = `${new Date(now).toISOString().slice(0, 10)}:${what}:${userId}`;
  const rows = await db
    .insert(aiDay)
    .values({ day, used: 1 })
    .onConflictDoUpdate({
      target: aiDay.day,
      set: { used: sql`${aiDay.used} + 1` },
      setWhere: sql`${aiDay.used} < ${limit}`,
    })
    .returning({ used: aiDay.used });
  return rows.length > 0;
}

/** Sprocket's own account, which the migrations make. */
export const OFFICIAL = "sprocket-team";

/** A new account starts out following @Sprocket. A child can't follow anyone. */
export async function followOfficial(
  db: Database,
  { id, ageGroup }: { id: string; ageGroup?: string | null },
) {
  if (ageGroup === "child" || id === OFFICIAL) return;
  // Nothing happens without the account, so signing up never fails for it.
  const [official] = await db.select({ id: user.id }).from(user).where(eq(user.id, OFFICIAL));
  if (!official) return;
  await db
    .insert(follow)
    .values({ followerId: id, followedId: OFFICIAL, createdAt: new Date() })
    .onConflictDoNothing();
}

/** `missing` for anyone they can't see, `refused` when their own account can't, and `limit` or `full` for too many. */
export type Outcome = "done" | "missing" | "refused" | "limit" | "full";

export async function followPerson(
  db: Database,
  viewer: string,
  username: string,
  now = Date.now(),
): Promise<Outcome> {
  if (!(await mayMeet(db, viewer, now))) return "refused";
  const id = await find(db, viewer, username, now);
  if (!id) return "missing";
  const mine = await db
    .select({ id: follow.followedId })
    .from(follow)
    .where(eq(follow.followerId, viewer));
  if (mine.some((row) => row.id === id)) return "done";
  if (mine.length >= MOST_FOLLOWS) return "full";
  if (!(await takeTurn(db, viewer, "follow", FOLLOWS_A_DAY, now))) return "limit";
  // Looks again in the same statement, because they may have blocked or hidden in between.
  const added = await db
    .insert(follow)
    .select(
      db
        .select({
          followerId: sql<string>`${viewer}`.as("follower_id"),
          followedId: user.id,
          createdAt: sql<Date>`${now}`.as("created_at"),
        })
        .from(user)
        .where(and(eq(user.id, id), visible(db, now), notBlocked(db, viewer))),
    )
    .onConflictDoNothing()
    .returning({ id: follow.followedId });
  if (!added.length) return "missing";
  await notify(db, { kind: "follow", userId: id, actorId: viewer, now });
  return "done";
}

const named = (db: Database, username: string) =>
  db.select({ id: user.id }).from(user).where(eq(user.username, username));

/** No limit: there is nothing to write without a follow, and those have one. */
export async function unfollowPerson(db: Database, viewer: string, username: string) {
  await db
    .delete(follow)
    .where(
      and(eq(follow.followerId, viewer), eq(follow.followedId, sql`(${named(db, username)})`)),
    );
}

export async function removeFollower(db: Database, viewer: string, username: string) {
  await db
    .delete(follow)
    .where(
      and(eq(follow.followedId, viewer), eq(follow.followerId, sql`(${named(db, username)})`)),
    );
}

export async function blockPerson(
  db: Database,
  viewer: string,
  username: string,
  now = Date.now(),
): Promise<Outcome> {
  if (!(await mayMeet(db, viewer, now))) return "refused";
  const id = await find(db, viewer, username, now);
  if (!id) return "missing";
  const mine = await db.select({ id: block.blockedId }).from(block).where(eq(block.userId, viewer));
  if (!mine.some((row) => row.id === id)) {
    if (mine.length >= MOST_BLOCKS) return "full";
    if (!(await takeTurn(db, viewer, "block", BLOCKS_A_DAY, now))) return "limit";
    await db
      .insert(block)
      .values({ userId: viewer, blockedId: id, createdAt: new Date(now) })
      .onConflictDoNothing();
  }
  // After the block, so a follow that arrives now is refused.
  await db
    .delete(follow)
    .where(
      or(
        and(eq(follow.followerId, viewer), eq(follow.followedId, id)),
        and(eq(follow.followerId, id), eq(follow.followedId, viewer)),
      ),
    );
  return "done";
}

export async function unblockPerson(db: Database, viewer: string, id: string) {
  await db.delete(block).where(and(eq(block.userId, viewer), eq(block.blockedId, id)));
}

export async function unblockNamed(db: Database, viewer: string, username: string) {
  await db
    .delete(block)
    .where(and(eq(block.userId, viewer), eq(block.blockedId, sql`(${named(db, username)})`)));
}

/** Without a username for anyone they couldn't look up, or blocking would follow someone to a new name. */
export async function blockedBy(db: Database, viewer: string, now = Date.now()) {
  const rows = await db
    .select({
      id: user.id,
      username: user.username,
      profile: user.profile,
      shown: yes(and(visible(db, now), notExists(blocks(db, user.id, viewer)))),
    })
    .from(block)
    .innerJoin(user, eq(user.id, block.blockedId))
    .where(eq(block.userId, viewer))
    .orderBy(desc(block.createdAt), user.id);
  return rows.map(({ id, username, profile, shown }) => ({
    id,
    username: shown ? username : null,
    color: shown ? colorOf(profile) : ("gray" as const),
  }));
}

export type List = "followers" | "following";

/** Everyone in one of someone's lists that the viewer could look up. */
const listed = (db: Database, of: string, list: List, viewer: string | null, now: number) =>
  and(
    eq(list === "followers" ? follow.followedId : follow.followerId, of),
    visible(db, now),
    viewer ? notBlocked(db, viewer) : undefined,
  );

const other = (list: List) => (list === "followers" ? follow.followerId : follow.followedId);

async function size(db: Database, of: string, list: List, viewer: string | null, now: number) {
  const [row] = await db
    .select({ n: count() })
    .from(follow)
    .innerJoin(user, eq(user.id, other(list)))
    .where(listed(db, of, list, viewer, now));
  return row?.n ?? 0;
}

export interface Relation {
  following: boolean;
  followsYou: boolean;
  friends: boolean;
  /** Always false for anyone who isn't a friend. */
  online: boolean;
  blocked: boolean;
}

/**
 * What a profile adds about people. `gone` when its owner blocked the viewer, and `relation` is null
 * for the owner, someone signed out, or an account that takes no part.
 */
export async function peopleOn(
  db: Database,
  viewer: string | null,
  owner: string,
  now = Date.now(),
): Promise<
  { gone: true } | { gone: false; counts: Record<List, number>; relation: Relation | null }
> {
  if (viewer && viewer !== owner && (await blocks(db, owner, viewer)).length) return { gone: true };
  const relationOf = async () => {
    if (!viewer || viewer === owner || !(await mayMeet(db, viewer, now))) return null;
    const [row] = await db
      .select({
        following: yes(follows(db, viewer, user.id)),
        followsYou: yes(follows(db, user.id, viewer)),
        friends: yes(friends(db, viewer, now)),
        online: yes(and(friends(db, viewer, now), online(db, now))),
        blocked: yes(exists(blocks(db, viewer, user.id))),
      })
      .from(user)
      .where(eq(user.id, owner));
    return row ?? null;
  };
  const [followers, following, relation] = await Promise.all([
    size(db, owner, "followers", viewer, now),
    size(db, owner, "following", viewer, now),
    relationOf(),
  ]);
  return { gone: false, counts: { followers, following }, relation };
}

export interface Listed {
  username: string;
  color: ProfileColor;
  badge: Badge | null;
  /** With the viewer. */
  friends: boolean;
  online: boolean;
}

/** One page of a list, newest first, or null for a profile the viewer can't open. No dates: they're only for the order. */
export async function listOf(
  db: Database,
  viewer: string,
  username: string,
  list: List,
  page = 1,
  now = Date.now(),
): Promise<{ mine: boolean; people: Listed[]; more: boolean } | null> {
  if (!(await mayMeet(db, viewer, now))) return null;
  const [self] = await db.select({ username: user.username }).from(user).where(eq(user.id, viewer));
  const mine = !!self?.username && sameUsername(self.username, username);
  const of = mine ? viewer : await find(db, viewer, username, now);
  if (!of) return null;
  const rows = await db
    .select({
      username: user.username,
      profile: user.profile,
      badge: user.badge,
      friends: yes(friends(db, viewer, now)),
      online: yes(and(friends(db, viewer, now), online(db, now))),
    })
    .from(follow)
    .innerJoin(user, eq(user.id, other(list)))
    .where(listed(db, of, list, viewer, now))
    .orderBy(desc(follow.createdAt), user.id)
    .limit(PAGE + 1)
    .offset((page - 1) * PAGE);
  return {
    mine,
    more: rows.length > PAGE,
    people: rows.slice(0, PAGE).map(({ username, profile, badge, ...rest }) => ({
      ...rest,
      username: username!,
      color: colorOf(profile),
      badge: readBadge(badge),
    })),
  };
}

/** For Download My Data: only people whose profile they could open, and no dates. */
export async function peopleData(db: Database, userId: string, now = Date.now()) {
  const names = async (list: List) =>
    (
      await db
        .select({ username: user.username })
        .from(follow)
        .innerJoin(user, eq(user.id, other(list)))
        .where(listed(db, userId, list, userId, now))
        .orderBy(user.username)
    ).map((row) => row.username);
  const [followers, following, blocked] = await Promise.all([
    names("followers"),
    names("following"),
    blockedBy(db, userId, now),
  ]);
  return { followers, following, blocked: blocked.map((b) => b.username ?? "Hidden profile") };
}

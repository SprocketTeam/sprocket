import { and, eq, isNotNull, notExists, sql } from "void/db";
import { staffMember, user } from "../../../db/schema.ts";
import { MAX_USERNAME, MIN_USERNAME, tidyUsername } from "../account/username.ts";
import { readBadge, type Badge } from "@sprocket/ui/lib/badges";
import type { UsernameScope } from "../people/usernameScope.ts";
import type { ProfileColor } from "../profile/profile.ts";
import { colorOf, takeTurn } from "./follows.ts";
import type { OrgDatabase } from "./orgAccess.ts";
import { whoToInviteToOrg } from "./orgInvites.ts";
import { whoToInviteToOrgTeam } from "./orgTeams.ts";
import { whoToInvite, whoToOffer } from "./teams.ts";

// Usernames that start with what someone typed, for fields that name an account. Each place has its
// own rule, next to the action it's for, and that action checks everything again.

export const MOST_FOUND = 8;
export const SEARCHES_A_DAY = 1000;

export interface FoundUsername {
  username: string;
  color: ProfileColor;
  badge: Badge | null;
  /** Only for staff who look someone up. */
  id?: string;
}

const NAME = new RegExp(`^[a-z0-9_]{${MIN_USERNAME},${MAX_USERNAME}}$`, "i");

/** Staff can only be adults with a verified email, as in `addStaff`. */
const newStaff = (db: Pick<OrgDatabase, "select">) =>
  and(
    eq(user.emailVerified, true),
    sql`coalesce(${user.ageGroup}, '') not in ('child', 'teen')`,
    notExists(
      db
        .select({ one: sql`1` })
        .from(staffMember)
        .where(eq(staffMember.userId, user.id)),
    ),
  );

/** Throws when this person can't do it at all. Whoever calls this checks staff. */
function rule(db: OrgDatabase, me: string, { for: what, id }: UsernameScope, now: number) {
  switch (what) {
    case "team":
      return whoToInvite(db, me, id, now);
    case "team-owner":
      return whoToOffer(db, me, id, now);
    case "organization":
      return whoToInviteToOrg(db, me, id, now);
    case "organization-team":
      return whoToInviteToOrgTeam(db, me, id, now);
    case "new-staff":
      return newStaff(db);
    case "user":
      return isNotNull(user.username);
  }
}

export async function findUsernames(
  db: OrgDatabase,
  me: string,
  scope: UsernameScope,
  typed: string,
  now = Date.now(),
): Promise<FoundUsername[]> {
  const start = tidyUsername(typed);
  if (!NAME.test(start)) return [];
  if (!(await takeTurn(db, me, "username-search", SEARCHES_A_DAY, now))) return [];
  const rows = await db
    .select({
      id: user.id,
      username: user.username,
      profile: user.profile,
      badge: user.badge,
    })
    .from(user)
    .where(
      and(
        // A range, so the index does it. `~` comes after everything a username can have.
        sql`${user.username} >= ${start} and ${user.username} < ${`${start}~`}`,
        await rule(db, me, scope, now),
      ),
    )
    .orderBy(sql`length(${user.username})`, user.username)
    .limit(MOST_FOUND);
  return rows.map(({ id, username, profile, badge }) => ({
    username: username!,
    color: colorOf(profile),
    badge: readBadge(badge),
    ...(scope.for === "user" && { id }),
  }));
}

import { and, eq, inArray } from "void/db";
import { member, organization, user } from "../../../db/schema.ts";
import { readBadge, type Badge } from "@sprocket/ui/lib/badges";
import { isChild } from "./childAccounts.ts";
import { visible } from "./follows.ts";
import type { Database } from "./notify.ts";

/**
 * Which makers of a list of projects can show them on Sprocket. Children and members of an
 * organization can't, as in `planFor`. The studio already left out anyone banned.
 */
export async function ownersOf(db: Database, ids: string[]): Promise<Set<string>> {
  const userIds = [...new Set(ids)];
  if (!userIds.length) return new Set();
  const [people, members] = await Promise.all([
    db.select({ id: user.id, ageGroup: user.ageGroup }).from(user).where(inArray(user.id, userIds)),
    db
      .select({ userId: member.userId })
      .from(member)
      .innerJoin(organization, eq(member.organizationId, organization.id))
      .where(
        and(
          inArray(member.userId, userIds),
          eq(member.role, "member"),
          eq(organization.status, "approved"),
        ),
      ),
  ]);
  const hidden = new Set(members.map((row) => row.userId));
  return new Set(
    people
      .filter((person) => !isChild(person) && !hidden.has(person.id))
      .map((person) => person.id),
  );
}

/** Which of them have a profile that other people can see, with their badges. */
export async function profilesShown(
  db: Database,
  ids: string[],
  now = Date.now(),
): Promise<Map<string, Badge | null>> {
  const userIds = [...new Set(ids)];
  if (!userIds.length) return new Map();
  const rows = await db
    .select({ id: user.id, badge: user.badge })
    .from(user)
    .where(and(inArray(user.id, userIds), visible(db, now)));
  return new Map(rows.map((row) => [row.id, readBadge(row.badge)]));
}

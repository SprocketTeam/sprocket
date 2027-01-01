import { and, eq, exists, or, sql } from "void/db";
import { member, organization, user } from "../../../db/schema.ts";
import type { Database } from "./notify.ts";
import { staffAccess, type Person } from "./staffAccess.ts";

/** Whether someone may keep more than one account signed in: staff, and who elevated staff let. */
export async function maySwitch(db: Pick<Database, "select">, person: Person, wayIn: string[]) {
  if (await staffAccess(db, person, wayIn)) return true;
  const throughOrganization = db
    .select({ one: sql`1` })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(
      and(
        eq(member.userId, user.id),
        eq(organization.status, "approved"),
        eq(organization.switching, true),
      ),
    );
  const rows = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.id, person.id), or(eq(user.switching, true), exists(throughOrganization))));
  return rows.length > 0;
}

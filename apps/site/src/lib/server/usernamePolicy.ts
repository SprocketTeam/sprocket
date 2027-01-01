import { and, eq } from "void/db";
import { member, organization } from "../../../db/schema.ts";
import type { OrgDatabase } from "./orgAccess.ts";

/** An organization that someone is in and that doesn't let its people sign in with a username, or null. */
export async function usernameSignInOffBy(
  db: Pick<OrgDatabase, "select">,
  userId: string,
): Promise<string | null> {
  const [found] = await db
    .select({ name: organization.name })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(and(eq(member.userId, userId), eq(organization.usernameSignIn, false)))
    .limit(1);
  return found?.name ?? null;
}

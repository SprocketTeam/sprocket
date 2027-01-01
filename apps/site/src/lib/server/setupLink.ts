import { and, eq, gt } from "void/db";
import { verification } from "../../../db/schema.ts";
import { managedOf } from "./managed.ts";
import type { OrgDatabase } from "./orgAccess.ts";
import { hashOf, TOKEN } from "./secrets.ts";

/** The organization that manages the account a password link is for, if it made the account. Only for who has the link. */
export async function linkOrganization(
  db: Pick<OrgDatabase, "select">,
  secret: string,
  now = Date.now(),
): Promise<string | null> {
  if (!TOKEN.test(secret)) return null;
  const [link] = await db
    .select({ value: verification.value })
    .from(verification)
    .where(
      and(
        eq(verification.identifier, `email-reset:${await hashOf(secret)}`),
        gt(verification.expiresAt, new Date(now)),
      ),
    );
  if (!link) return null;
  const { userId } = JSON.parse(link.value) as { userId: string };
  const managed = await managedOf(db, userId);
  return managed && managed.origin === "organization" && !managed.leftAt
    ? managed.organizationName
    : null;
}

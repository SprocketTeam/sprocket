import { and, eq } from "void/db";
import { guardian, user } from "../../../db/schema.ts";
import { APPEALS, PARENT_EMAIL_REASON } from "./bans.ts";
import type { Mail } from "./email.ts";
import type { OrgDatabase } from "./orgAccess.ts";

// A child's account that was allowed with the child's own email (ADR 0109).

/** The account and the address that allowed it, or null for one that no parent allowed. */
export async function childByUsername(db: Pick<OrgDatabase, "select">, username: string) {
  const [row] = await db
    .select({ id: user.id, username: user.username, email: guardian.email })
    .from(user)
    .innerJoin(guardian, eq(guardian.userId, user.id))
    .where(and(eq(user.username, username), eq(user.ageGroup, "child")));
  return row ?? null;
}

export const suspendedMail = (to: string, username: string): Mail => ({
  kind: "notice",
  to,
  subject: `The Sprocket account "${username}" is suspended`,
  text: `The Sprocket account "${username}" can't be used now. Signing in still works, to download its data or delete it.

Why: ${PARENT_EMAIL_REASON}

If you think this is a mistake, write to ${APPEALS} and say what happened. Don't reply to this email, because nobody reads the replies.`,
});

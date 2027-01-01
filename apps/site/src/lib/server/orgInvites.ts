import { ORG_ROLES, type OrgRole } from "@sprocket/course";
import { and, count, eq, gt, ne, notExists, sql } from "void/db";
import { invitation, member, user } from "../../../db/schema.ts";
import { PageError } from "../pageError.ts";
import { notBlocked, takeTurn, visible } from "./follows.ts";
import { mustRun, type OrgDatabase } from "./orgAccess.ts";

// Inviting an account to an organization by its username. The invitation needs its email, but nobody
// in the organization sees that one until the person joins, so its id says how it was made.

const BY_USERNAME = "username-";
const WEEK = 7 * 24 * 60 * 60 * 1000;
/** The same as Better Auth's. */
export const MOST_PENDING = 100;
const INVITES_A_DAY = 200;

export const byUsername = (invitationId: string) => invitationId.startsWith(BY_USERNAME);

const one = { one: sql`1` };

const pending = (organizationId: string, now: number) =>
  and(
    eq(invitation.organizationId, organizationId),
    eq(invitation.status, "pending"),
    gt(invitation.expiresAt, new Date(now)),
  );

/** Everyone whose profile this person can open, and who isn't there already. */
export async function whoToInviteToOrg(
  db: OrgDatabase,
  me: string,
  organizationId: string,
  now = Date.now(),
) {
  const { org } = await mustRun(db, organizationId, me);
  return and(
    ne(user.id, me),
    visible(db, now),
    notBlocked(db, me),
    notExists(
      db
        .select(one)
        .from(member)
        .where(and(eq(member.organizationId, org.id), eq(member.userId, user.id))),
    ),
    notExists(
      db
        .select(one)
        .from(invitation)
        .where(and(pending(org.id, now), sql`${invitation.email} = lower(${user.email})`)),
    ),
  );
}

export async function inviteToOrg(
  db: OrgDatabase,
  me: string,
  organizationId: string,
  username: string,
  role: unknown,
  now = Date.now(),
) {
  const { org, role: mine } = await mustRun(db, organizationId, me);
  const as: OrgRole | undefined = ORG_ROLES.find((known) => known === role);
  if (!as) throw new PageError(400, "Pick a role.");
  if (as === "owner" && mine !== "owner")
    throw new PageError(403, "Only an owner can invite another one.");
  if (!(await takeTurn(db, me, "org-invite", INVITES_A_DAY, now)))
    throw new PageError(429, "You did this too many times today. Try again tomorrow.");
  const [waiting] = await db.select({ n: count() }).from(invitation).where(pending(org.id, now));
  if ((waiting?.n ?? 0) >= MOST_PENDING)
    throw new PageError(409, `${MOST_PENDING} invitations are waiting. Cancel one first.`);
  const [person] = await db
    .select({ email: user.email })
    .from(user)
    .where(and(eq(user.username, username), await whoToInviteToOrg(db, me, org.id, now)));
  if (!person)
    throw new PageError(
      404,
      "You can't invite that person. Check the username. They may be here, have an invitation, or have a hidden profile.",
    );
  await db.insert(invitation).values({
    id: `${BY_USERNAME}${crypto.randomUUID()}`,
    organizationId: org.id,
    email: person.email.toLowerCase(),
    role: as,
    status: "pending",
    expiresAt: new Date(now + WEEK),
    createdAt: new Date(now),
    inviterId: me,
  });
}

/** Better Auth's own answers with the whole invitation, and so with the email. */
export async function cancelOrgInvite(
  db: OrgDatabase,
  me: string,
  organizationId: string,
  id: string,
) {
  const { org } = await mustRun(db, organizationId, me);
  await db
    .update(invitation)
    .set({ status: "canceled" })
    .where(
      and(
        eq(invitation.id, id),
        eq(invitation.organizationId, org.id),
        eq(invitation.status, "pending"),
      ),
    );
}

import { accountName } from "@sprocket/course";
import { and, eq, isNotNull, isNull, sql } from "void/db";
import {
  account,
  invitation,
  managedAccount,
  member,
  orgDomain,
  organization,
  passkey,
  user,
} from "../../../db/schema.ts";
import { roleOf } from "../account/org.ts";
import { statusOf } from "../account/orgStatus.ts";
import { readApprovers, readLeaving, runs, teaches } from "../organizations/managed.ts";
import { byUsername } from "./orgInvites.ts";
import { notBlocked, visible } from "./follows.ts";
import { managedOf, mayApprove } from "./managed.ts";
import { membership, verifiedDomains, type OrgDatabase } from "./orgAccess.ts";
import { recordFor } from "./orgAccounts.ts";
import { offlineAllowedIn, onlineIn } from "./presence.ts";

// What each role gets of an organization's page (ADR 0109). A member gets no list at all.

const day = (at: Date | null) => at?.toISOString() ?? null;

export async function orgPage(db: OrgDatabase, me: string, slug: string) {
  const [found] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(eq(organization.slug, slug));
  const mine = found && (await membership(db, found.id, me));
  if (!mine) return null;
  const { org, role } = mine;
  const [admin, teacher, approves] = [runs(role), teaches(role), mayApprove(org, role)];
  const [people, leaving, requests, managed, online, offlineAllowed, invitations, domains, [own]] =
    await Promise.all([
      teacher
        ? db
            .select({
              id: member.id,
              role: member.role,
              userId: member.userId,
              name: user.name,
              // All that a teen's account has (ADR 0074).
              username: user.username,
              email: user.email,
              origin: managedAccount.origin,
              endsAt: managedAccount.endsAt,
              noSignIn: sql<number>`(${managedAccount.origin} = 'organization'
                and not exists (select 1 from ${account} where ${account.userId} = ${user.id})
                and not exists (select 1 from ${passkey} where ${passkey.userId} = ${user.id}))`.mapWith(
                Boolean,
              ),
            })
            .from(member)
            .innerJoin(user, eq(member.userId, user.id))
            .leftJoin(
              managedAccount,
              and(eq(managedAccount.userId, user.id), eq(managedAccount.organizationId, org.id)),
            )
            .where(eq(member.organizationId, org.id))
            .orderBy(member.createdAt)
        : [],
      admin
        ? db
            .select({
              userId: user.id,
              email: user.email,
              leftAt: managedAccount.leftAt,
              deleteAt: managedAccount.deleteAt,
            })
            .from(managedAccount)
            .innerJoin(user, eq(user.id, managedAccount.userId))
            .where(
              and(
                eq(managedAccount.organizationId, org.id),
                isNotNull(managedAccount.leftAt),
                isNull(managedAccount.personalAt),
              ),
            )
            .orderBy(managedAccount.deleteAt)
        : [],
      approves
        ? db
            .select({
              userId: user.id,
              name: user.name,
              username: user.username,
              email: user.email,
              requestedAt: managedAccount.requestedAt,
              deleteAt: managedAccount.deleteAt,
            })
            .from(managedAccount)
            .innerJoin(user, eq(user.id, managedAccount.userId))
            .where(
              and(
                eq(managedAccount.organizationId, org.id),
                eq(managedAccount.request, "asked"),
                isNull(managedAccount.personalAt),
              ),
            )
            .orderBy(managedAccount.requestedAt)
        : [],
      managedOf(db, me),
      onlineIn(db, org.id, me),
      offlineAllowedIn(db, org.id, me),
      admin
        ? db
            .select({
              id: invitation.id,
              email: invitation.email,
              role: invitation.role,
              status: invitation.status,
              expiresAt: invitation.expiresAt,
              // Only for one made with a username.
              username: sql<
                string | null
              >`case when ${and(visible(db, Date.now()), notBlocked(db, me))}
                then ${user.username} end`,
            })
            .from(invitation)
            .leftJoin(user, eq(user.email, invitation.email))
            .where(and(eq(invitation.organizationId, org.id), eq(invitation.status, "pending")))
            .orderBy(invitation.createdAt)
        : [],
      admin ? verifiedDomains(db, org.id) : [],
      admin ? db.select().from(orgDomain).where(eq(orgDomain.organizationId, org.id)) : [],
    ]);
  const here = managed?.organizationId === org.id ? managed : null;
  return {
    me,
    role,
    online,
    offlineAllowed: offlineAllowed ?? true,
    /** How this person's own account is managed, or null for an account of their own. */
    managed: here && {
      made: here.origin === "organization",
      endsAt: day(here.endsAt),
    },
    /** Whether they answer requests to keep an account. */
    approves,
    requests: requests.map(({ name, username, ...row }) => ({
      userId: row.userId,
      name: accountName({ name, username }),
      email: row.email,
      requestedAt: day(row.requestedAt)!,
      deleteAt: day(row.deleteAt),
    })),
    leaving: leaving.map((row) => ({
      userId: row.userId,
      email: row.email,
      leftAt: day(row.leftAt)!,
      deleteAt: day(row.deleteAt)!,
    })),
    plan: admin ? org.plan : null,
    domains,
    domain: own
      ? {
          domain: own.domain,
          record: recordFor(own.domain),
          token: own.token,
          verified: !!own.verifiedAt,
        }
      : null,
    rules: {
      leaving: readLeaving(org.leaving),
      leavingBy: readApprovers(org.leavingBy),
      memberTeams: org.memberTeams,
      usernameSignIn: org.usernameSignIn,
    },
    org: {
      id: org.id,
      name: org.name,
      slug: org.slug,
      status: statusOf(org.status),
      domain: org.domain,
      seats: org.seats,
      members: people.map(
        ({ id, role: has, userId, name, username, email, origin, endsAt, noSignIn }) => ({
          id,
          role: has,
          userId,
          user: { name: accountName({ name, username }), email },
          // Only admins decide about the account itself.
          own: admin && has !== "owner" && origin === "personal",
          endsAt: admin ? day(endsAt) : null,
          noSignIn: admin && noSignIn,
        }),
      ),
      invitations: invitations.map((i) => ({
        id: i.id,
        ...(byUsername(i.id)
          ? { email: null, username: i.username }
          : { email: i.email, username: null }),
        role: roleOf(i.role),
        status: i.status,
        expiresAt: i.expiresAt.toISOString(),
      })),
    },
  };
}

export type OrgPage = NonNullable<Awaited<ReturnType<typeof orgPage>>>;

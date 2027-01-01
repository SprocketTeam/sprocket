import { and, count, desc, asc, eq, gt, inArray, isNull, or, sql } from "void/db";
import type { SQLiteColumn } from "void/schema-d1";
import {
  ban,
  extensionSubmission,
  guardian,
  managedAccount,
  member,
  organization,
  user,
} from "../../../db/schema.ts";
import { tidyUsername } from "../account/username.ts";
import { readBadge } from "@sprocket/ui/lib/badges";
import { statusOf } from "../account/orgStatus.ts";
import {
  PAGE_SIZE,
  type ListAsked,
  type OrgView,
  type SubmissionView,
  type UserView,
} from "../staff/views.ts";
import type { Database } from "./notify.ts";

// Staff's lists of accounts, organizations, and extensions. The database finds, counts, and cuts
// them, so a page is as big with thousands of accounts as with ten. Whoever calls these checks staff.

/** `%` and `_` in what someone types are only letters. */
const has = (column: SQLiteColumn, text: string) =>
  sql`${column} like ${`%${text.replace(/[\\%_]/g, "\\$&")}%`} escape '\\'`;

const active = (now: number) =>
  and(isNull(ban.liftedAt), or(isNull(ban.until), gt(ban.until, new Date(now))));

const time = (at: Date | null) => at?.getTime() ?? null;

/** An account that says who a child's parent is only counts once its email is verified, like in `parentEmail`. */
const isParent = sql`${user.emailVerified} = 1 and ${user.ageGroup} = 'adult'
  and lower(${user.email}) in (select ${guardian.email} from ${guardian})`;

const isManaged = sql`${user.id} in (select ${managedAccount.userId} from ${managedAccount}
  where ${managedAccount.personalAt} is null)`;

const IN_VIEW: Record<Exclude<UserView, "banned">, ReturnType<typeof and>> = {
  all: undefined,
  adults: eq(user.ageGroup, "adult"),
  teens: eq(user.ageGroup, "teen"),
  children: eq(user.ageGroup, "child"),
  parents: isParent,
  managed: isManaged,
};

const fields = {
  id: user.id,
  username: user.username,
  name: user.name,
  email: user.email,
  emailVerified: user.emailVerified,
  ageGroup: user.ageGroup,
  createdAt: user.createdAt,
  badge: user.badge,
  switching: user.switching,
  parent: guardian.email,
  organization: sql<string | null>`case when ${managedAccount.personalAt} is null
    then ${managedAccount.organizationName} end`,
};

/** A child's address is made up, so theirs is the parent's. */
const personOf = ({ createdAt, email, badge, ...row }: Row) => ({
  ...row,
  badge: readBadge(badge),
  email: row.ageGroup === "child" ? null : email,
  joined: createdAt.getTime(),
});
interface Row {
  id: string;
  username: string | null;
  name: string;
  email: string;
  emailVerified: boolean;
  ageGroup: string | null;
  createdAt: Date;
  badge: string | null;
  switching: boolean;
  parent: string | null;
  organization: string | null;
}

export async function usersPage(
  db: Database,
  { view, text, page }: Omit<ListAsked<UserView>, "view"> & { view: Exclude<UserView, "banned"> },
  now = Date.now(),
) {
  const where = and(
    IN_VIEW[view],
    text
      ? or(
          has(user.username, tidyUsername(text)),
          has(user.name, text),
          and(sql`${user.ageGroup} is not 'child'`, has(user.email, text)),
          has(guardian.email, text),
        )
      : undefined,
  );
  const [rows, [all]] = await Promise.all([
    db
      .select(fields)
      .from(user)
      .leftJoin(guardian, eq(guardian.userId, user.id))
      .leftJoin(managedAccount, eq(managedAccount.userId, user.id))
      .where(where)
      .orderBy(desc(user.createdAt), user.id)
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db
      .select({ n: count() })
      .from(user)
      .leftJoin(guardian, eq(guardian.userId, user.id))
      .where(where),
  ]);
  const parents = rows.flatMap((row) =>
    row.emailVerified && row.ageGroup === "adult" ? [row.email.toLowerCase()] : [],
  );
  const [bans, children] = await Promise.all([
    rows.length
      ? db
          .select({ userId: ban.userId, kind: ban.kind })
          .from(ban)
          .where(
            and(
              active(now),
              inArray(
                ban.userId,
                rows.map(({ id }) => id),
              ),
            ),
          )
      : [],
    parents.length
      ? db
          .select({ email: guardian.email, username: user.username, id: user.id })
          .from(guardian)
          .innerJoin(user, eq(user.id, guardian.userId))
          .where(inArray(guardian.email, parents))
      : [],
  ]);
  return {
    total: all?.n ?? 0,
    people: rows.map((row) => ({
      ...personOf(row),
      ban: strongest(bans.filter(({ userId }) => userId === row.id)),
      children: parents.includes(row.email.toLowerCase())
        ? children
            .filter(({ email }) => email === row.email.toLowerCase())
            .map(({ id, username }) => ({ id, username: username ?? "" }))
        : [],
    })),
  };
}

export type StaffPerson = Awaited<ReturnType<typeof usersPage>>["people"][number];

/** For staff who aren't elevated: which organization someone is in stays out of what they get. */
export const withoutOrganizations = <T extends { organization: string | null }>(person: T): T => ({
  ...person,
  organization: null,
  ...("organizations" in person ? { organizations: [] } : {}),
});

const strongest = (bans: { kind: string }[]): "account" | "sharing" | null =>
  bans.some(({ kind }) => kind === "account") ? "account" : bans.length ? "sharing" : null;

const banFields = {
  id: ban.id,
  userId: ban.userId,
  kind: ban.kind,
  reason: ban.reason,
  was: ban.username,
  username: user.username,
  exists: user.id,
  createdAt: ban.createdAt,
  until: ban.until,
  liftedAt: ban.liftedAt,
};

type BanFound = Pick<
  typeof ban.$inferSelect,
  "id" | "userId" | "kind" | "reason" | "createdAt" | "until" | "liftedAt"
> & { was: string; username: string | null; exists: string | null };

const banOf = (
  { was, username, exists, createdAt, until, liftedAt, ...row }: BanFound,
  now: number,
) => ({
  ...row,
  username: username ?? was,
  deleted: exists === null,
  since: createdAt.getTime(),
  until: time(until),
  lifted: time(liftedAt),
  active: !liftedAt && (!until || until.getTime() > now),
});

export type StaffBan = ReturnType<typeof banOf>;

/** From the bans and not the accounts, because a ban stays after its account is deleted. */
export async function bansPage(
  db: Database,
  { text, page }: Pick<ListAsked<UserView>, "text" | "page">,
  now = Date.now(),
) {
  const where = and(
    active(now),
    text
      ? or(
          has(ban.username, tidyUsername(text)),
          has(user.username, tidyUsername(text)),
          and(sql`${user.ageGroup} is not 'child'`, has(user.email, text)),
          has(ban.reason, text),
        )
      : undefined,
  );
  const [rows, [all]] = await Promise.all([
    db
      .select(banFields)
      .from(ban)
      .leftJoin(user, eq(user.id, ban.userId))
      .where(where)
      .orderBy(desc(ban.createdAt), ban.id)
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(ban).leftJoin(user, eq(user.id, ban.userId)).where(where),
  ]);
  return { total: all?.n ?? 0, bans: rows.map((row) => banOf(row, now)) };
}

/** Everything staff see of one account, or null when it isn't there. */
export async function staffUser(db: Database, id: string, now = Date.now()) {
  const [row] = await db
    .select(fields)
    .from(user)
    .leftJoin(guardian, eq(guardian.userId, user.id))
    .leftJoin(managedAccount, eq(managedAccount.userId, user.id))
    .where(eq(user.id, id));
  if (!row) return null;
  const parent = row.emailVerified && row.ageGroup === "adult";
  const [children, bans, organizations] = await Promise.all([
    parent
      ? db
          .select({ id: user.id, username: user.username })
          .from(guardian)
          .innerJoin(user, eq(user.id, guardian.userId))
          .where(eq(guardian.email, row.email.toLowerCase()))
      : [],
    db
      .select(banFields)
      .from(ban)
      .leftJoin(user, eq(user.id, ban.userId))
      .where(eq(ban.userId, id))
      .orderBy(desc(ban.createdAt)),
    db
      .select({ name: organization.name, role: member.role })
      .from(member)
      .innerJoin(organization, eq(organization.id, member.organizationId))
      .where(eq(member.userId, id)),
  ]);
  return {
    ...personOf(row),
    children: children.map(({ id, username }) => ({ id, username: username ?? "" })),
    bans: bans.map((found) => banOf(found, now)),
    organizations,
  };
}

export async function organizationsPage(db: Database, { view, text, page }: ListAsked<OrgView>) {
  const where = and(
    view === "all" ? undefined : eq(organization.status, view),
    text
      ? or(
          has(organization.name, text),
          has(organization.slug, text),
          has(organization.domain, text),
          sql`${organization.id} in (select ${member.organizationId} from ${member}
            inner join ${user} on ${user.id} = ${member.userId}
            where ${member.role} = 'owner'
              and (${has(user.email, text)} or ${has(user.username, tidyUsername(text))}))`,
        )
      : undefined,
  );
  const [rows, [all]] = await Promise.all([
    db
      .select({
        id: organization.id,
        name: organization.name,
        status: organization.status,
        domain: organization.domain,
        seats: organization.seats,
        switching: organization.switching,
        createdAt: organization.createdAt,
      })
      .from(organization)
      .where(where)
      // Waiting ones first.
      .orderBy(
        sql`${organization.status} <> 'pending'`,
        desc(organization.createdAt),
        organization.id,
      )
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(organization).where(where),
  ]);
  const ids = rows.map(({ id }) => id);
  const [owners, members] = ids.length
    ? await Promise.all([
        db
          .select({
            org: member.organizationId,
            id: user.id,
            name: user.name,
            username: user.username,
            email: user.email,
          })
          .from(member)
          .innerJoin(user, eq(member.userId, user.id))
          .where(and(eq(member.role, "owner"), inArray(member.organizationId, ids))),
        db
          .select({ org: member.organizationId, n: count() })
          .from(member)
          .where(inArray(member.organizationId, ids))
          .groupBy(member.organizationId),
      ])
    : [[], []];
  return {
    total: all?.n ?? 0,
    organizations: rows.map(({ createdAt, status, ...row }) => ({
      ...row,
      status: statusOf(status),
      created: createdAt.getTime(),
      members: members.find(({ org }) => org === row.id)?.n ?? 0,
      owners: owners
        .filter(({ org }) => org === row.id)
        .map(({ id, name, username, email }) => ({ id, name: name || (username ?? ""), email })),
    })),
  };
}

export type StaffOrganization = Awaited<
  ReturnType<typeof organizationsPage>
>["organizations"][number];

export async function submissionsPage(
  db: Database,
  { view, text, page }: ListAsked<SubmissionView>,
) {
  const where = and(
    eq(extensionSubmission.status, view),
    text
      ? or(
          has(extensionSubmission.name, text),
          has(extensionSubmission.url, text),
          has(extensionSubmission.repository, text),
          has(user.username, tidyUsername(text)),
        )
      : undefined,
  );
  const from = eq(user.id, extensionSubmission.userId);
  const [rows, [all]] = await Promise.all([
    db
      .select({
        id: extensionSubmission.id,
        name: extensionSubmission.name,
        url: extensionSubmission.url,
        repository: extensionSubmission.repository,
        notes: extensionSubmission.notes,
        answer: extensionSubmission.answer,
        createdAt: extensionSubmission.createdAt,
        username: user.username,
        badge: user.badge,
      })
      .from(extensionSubmission)
      .innerJoin(user, from)
      .where(where)
      // Whoever waited longest goes first.
      .orderBy(
        (view === "waiting" ? asc : desc)(extensionSubmission.createdAt),
        extensionSubmission.id,
      )
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(extensionSubmission).innerJoin(user, from).where(where),
  ]);
  return {
    total: all?.n ?? 0,
    submissions: rows.map(({ createdAt, badge, ...row }) => ({
      ...row,
      badge: readBadge(badge),
      at: createdAt.getTime(),
    })),
  };
}

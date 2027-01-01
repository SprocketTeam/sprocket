import type { OrgRole } from "@sprocket/course";
import { and, eq, isNull, sql } from "void/db";
import {
  account,
  invitation,
  managedAccount,
  member,
  orgDomain,
  organization,
  passkey,
  ssoProvider,
  user,
  verification,
} from "../../../db/schema.ts";
import { roleOf } from "../account/org.ts";
import { cleanDomain, DOMAIN_PATTERN } from "../account/orgStatus.ts";
import { MOST_NEW_ACCOUNTS } from "../organizations/managed.ts";
import { PageError } from "../pageError.ts";
import { takeTurn } from "./follows.ts";
import { managedOf } from "./managed.ts";
import {
  among,
  domainOf,
  insertFrom,
  mustBeApproved,
  mustRun,
  verifiedDomains,
  within,
  type Org,
  type OrgDatabase,
} from "./orgAccess.ts";
import { hashOf, newToken } from "./secrets.ts";
import { newUsername } from "./usernames.ts";

// Accounts that an organization makes (ADR 0109): by an admin on its own domain, or by signing in
// through its identity provider. The organization manages them from the start.

const DAY = 24 * 60 * 60 * 1000;
export const SETUP_DAYS = 7;
export const ACCOUNTS_A_DAY = 1000;

export interface NewAccountWorld {
  /** How many more accounts fit. */
  room: () => Promise<number>;
  /** Staff closed sign-ups. */
  closed: () => Promise<boolean>;
  /** Whether nobody may sign up with it: after a ban, or because it's a staff address. */
  refused: (email: string) => Promise<boolean>;
}

export interface NewAccount {
  email: string;
  /** For the link that sets a password. Null when no account was made. */
  secret: string | null;
  problem: string | null;
}

const setup = async (userId: string, email: string, secret: string, now: number) => ({
  id: crypto.randomUUID(),
  // The same as a link from a password reset, so `/reset` opens it.
  identifier: `email-reset:${await hashOf(secret)}`,
  value: JSON.stringify({ userId, email }),
  expiresAt: new Date(now + SETUP_DAYS * DAY),
  createdAt: new Date(now),
  updatedAt: new Date(now),
});

const onDomain = (email: string, domains: string[]) =>
  domains.some((domain) => within(domainOf(email), domain));

export async function createAccounts(
  db: OrgDatabase,
  me: string,
  organizationId: string,
  emails: string[],
  role: OrgRole,
  { room, closed, refused }: NewAccountWorld,
  now = Date.now(),
): Promise<NewAccount[]> {
  const { org } = await mustRun(db, organizationId, me);
  mustBeApproved(org);
  if (role === "owner") throw new PageError(400, "Pick another role. An owner invites an owner.");
  const domains = await verifiedDomains(db, org.id);
  if (!domains.length) throw new PageError(409, "Verify the organization's domain first.");
  const all = [...new Set(emails.map((email) => email.trim().toLowerCase()).filter(Boolean))];
  if (!all.length) throw new PageError(400, "Enter at least one email.");
  if (all.length > MOST_NEW_ACCOUNTS)
    throw new PageError(400, `Make at most ${MOST_NEW_ACCOUNTS} accounts at a time.`);
  if (await closed()) throw new PageError(403, "New accounts are paused right now.");
  if ((await room()) < all.length)
    throw new PageError(409, "Sprocket doesn't have room for this many new accounts right now.");
  const there = new Set(
    (await db.select({ email: user.email }).from(user).where(among(user.email, all))).map(
      (row) => row.email,
    ),
  );
  const made: NewAccount[] = [];
  for (const email of all) {
    const problem = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      ? "This isn't an email address."
      : !onDomain(email, domains)
        ? `This isn't on ${domains.join(" or ")}.`
        : there.has(email)
          ? "This email has an account already. Invite them instead."
          : (await refused(email))
            ? "This email can't be used."
            : null;
    if (problem) {
      made.push({ email, secret: null, problem });
      continue;
    }
    if (!(await takeTurn(db, org.id, "org-account", ACCOUNTS_A_DAY, now)))
      throw new PageError(
        429,
        "The organization made too many accounts today. Try again tomorrow.",
      );
    const id = crypto.randomUUID();
    const secret = newToken();
    const at = new Date(now);
    await db.batch([
      // No name and no age: it may be someone under 13, and nothing here needs either.
      db.insert(user).values({
        id,
        name: "",
        email,
        // The organization owns the domain, so the address is the person's as far as it says so.
        emailVerified: true,
        username: newUsername(),
        createdAt: at,
        updatedAt: at,
      }),
      db.insert(member).values({
        id: crypto.randomUUID(),
        organizationId: org.id,
        userId: id,
        role,
        createdAt: at,
      }),
      db.insert(managedAccount).values(newRow(id, org, role, now)),
      db.insert(verification).values(await setup(id, email, secret, now)),
    ]);
    made.push({ email, secret, problem: null });
  }
  return made;
}

const newRow = (userId: string, org: Pick<Org, "id" | "name">, role: OrgRole, now: number) => ({
  userId,
  organizationId: org.id,
  organizationName: org.name,
  origin: "organization",
  createdAt: new Date(now),
  // A member has nothing shared to hide, and never could.
  sharesPaused: role === "member",
});

/** Whether someone can sign in to the account yet. An admin can only make a link until they can. */
const waysIn = async (db: OrgDatabase, userId: string) => {
  const [[ways], [keys]] = await Promise.all([
    db.select({ id: account.id }).from(account).where(eq(account.userId, userId)).limit(1),
    db.select({ id: passkey.id }).from(passkey).where(eq(passkey.userId, userId)).limit(1),
  ]);
  return !!ways || !!keys;
};

export async function newSetupLink(
  db: OrgDatabase,
  me: string,
  organizationId: string,
  userId: string,
  now = Date.now(),
): Promise<string> {
  const { org } = await mustRun(db, organizationId, me);
  mustBeApproved(org);
  const [person] = await db
    .select({ email: user.email })
    .from(managedAccount)
    .innerJoin(user, eq(user.id, managedAccount.userId))
    .where(
      and(
        eq(managedAccount.userId, userId),
        eq(managedAccount.organizationId, org.id),
        eq(managedAccount.origin, "organization"),
        isNull(managedAccount.leftAt),
      ),
    );
  if (!person) throw new PageError(404, "Pick someone in the organization.");
  if (await waysIn(db, userId))
    throw new PageError(409, "They have a way to sign in. They can reset their password there.");
  const secret = newToken();
  await db.batch([
    db
      .delete(verification)
      .where(
        and(
          sql`${verification.identifier} like 'email-reset:%'`,
          eq(verification.value, JSON.stringify({ userId, email: person.email })),
        ),
      ),
    db.insert(verification).values(await setup(userId, person.email, secret, now)),
  ]);
  return secret;
}

// The organization's domain. One with single sign-on proves it there, with its own record.

export const recordFor = (domain: string) => `_sprocket-verify.${domain}`;

/** Starts over with a new record when the domain is another one. */
export async function claimDomain(
  db: OrgDatabase,
  me: string,
  organizationId: string,
  typed: string,
) {
  const { org } = await mustRun(db, organizationId, me);
  const domain = cleanDomain(typed);
  if (!DOMAIN_PATTERN.test(domain))
    throw new PageError(400, "Enter an email domain like example.org.");
  const [mine] = await db.select().from(orgDomain).where(eq(orgDomain.organizationId, org.id));
  if (mine?.domain === domain) return;
  const set = { domain, token: newToken(), verifiedAt: null };
  await db
    .insert(orgDomain)
    .values({ organizationId: org.id, ...set })
    .onConflictDoUpdate({ target: orgDomain.organizationId, set });
}

export async function dropDomain(db: OrgDatabase, me: string, organizationId: string) {
  const { org } = await mustRun(db, organizationId, me);
  await db.delete(orgDomain).where(eq(orgDomain.organizationId, org.id));
}

/** `lookUp` gives the TXT records of a name. */
export async function checkDomain(
  db: OrgDatabase,
  me: string,
  organizationId: string,
  lookUp: (name: string) => Promise<string[]>,
  now = Date.now(),
) {
  const { org } = await mustRun(db, organizationId, me);
  const [mine] = await db.select().from(orgDomain).where(eq(orgDomain.organizationId, org.id));
  if (!mine) throw new PageError(404, "Enter the domain first.");
  if (mine.verifiedAt) return;
  if (!(await takeTurn(db, org.id, "org-domain", 100, now)))
    throw new PageError(429, "You checked too many times today. Try again tomorrow.");
  if (!(await lookUp(recordFor(mine.domain))).includes(mine.token))
    throw new PageError(
      409,
      "The record isn't there yet. DNS changes can take a while; try again later.",
    );
  const [other] = await db
    .select({ id: orgDomain.organizationId })
    .from(orgDomain)
    .where(
      and(
        eq(orgDomain.domain, mine.domain),
        sql`${orgDomain.verifiedAt} is not null`,
        sql`${orgDomain.organizationId} <> ${org.id}`,
      ),
    );
  if (other) throw new PageError(409, "Another organization on Sprocket has this domain.");
  // Only for the domain that was checked, if someone typed another one meanwhile.
  await db
    .update(orgDomain)
    .set({ verifiedAt: new Date(now) })
    .where(and(eq(orgDomain.organizationId, org.id), eq(orgDomain.token, mine.token)));
}

// Single sign-on.

export const PERSONAL_ACCOUNT = "personal_account";

async function providerOf(db: OrgDatabase, providerId: string) {
  const [row] = await db
    .select({ org: organization, domain: ssoProvider.domain, verified: ssoProvider.domainVerified })
    .from(ssoProvider)
    .innerJoin(organization, eq(organization.id, ssoProvider.organizationId))
    .where(eq(ssoProvider.providerId, providerId));
  return row ?? null;
}

export async function providerOpen(db: OrgDatabase, providerId: string) {
  const found = await providerOf(db, providerId);
  return !!found?.verified && found.org.status === "approved";
}

/** Whether a provider may make an account with this email: only on the domain that it proved. */
export async function mayMakeAccount(db: OrgDatabase, providerId: string, email: string) {
  const found = await providerOf(db, providerId);
  return (
    !!found?.verified &&
    found.org.status === "approved" &&
    onDomain(
      email,
      found.domain.split(",").map((domain) => domain.trim().toLowerCase()),
    )
  );
}

/**
 * Whether a provider may become a way into this account. Never into a personal one, because its
 * owner didn't agree to the organization managing it. True for one that isn't an organization's.
 */
export async function mayLink(db: OrgDatabase, providerId: string, userId: string) {
  const found = await providerOf(db, providerId);
  if (!found) return true;
  const managed = await managedOf(db, userId);
  if (managed && !managed.personalAt) return managed.organizationId === found.org.id;
  // Being made right now: it has no other way in, and nobody is in an organization with it.
  if (await waysIn(db, userId)) return false;
  const [there] = await db
    .select({ id: member.id })
    .from(member)
    .where(eq(member.userId, userId))
    .limit(1);
  return !there;
}

/** After each sign-in through a provider. A new account joins, and someone who left doesn't come back in. */
export async function ssoSignedIn(
  db: OrgDatabase,
  providerId: string,
  person: { id: string; email: string },
  now = Date.now(),
) {
  const found = await providerOf(db, providerId);
  if (!found || (await managedOf(db, person.id))) return;
  const { org } = found;
  const mine = and(
    eq(invitation.organizationId, org.id),
    eq(invitation.email, person.email.toLowerCase()),
    eq(invitation.status, "pending"),
    sql`${invitation.expiresAt} > ${now}`,
  );
  const [invited] = await db.select({ role: invitation.role }).from(invitation).where(mine);
  const asked = roleOf(invited?.role);
  const role = asked === "owner" ? "member" : asked;
  await db.batch([
    db
      .insert(managedAccount)
      .values(newRow(person.id, org, role, now))
      .onConflictDoNothing(),
    insertFrom(
      db,
      member,
      {
        id: crypto.randomUUID(),
        organizationId: org.id,
        userId: person.id,
        role,
        createdAt: now,
      },
      sql`where not exists (select 1 from ${member}
        where ${member.organizationId} = ${org.id} and ${member.userId} = ${person.id})`,
    ),
    db.update(invitation).set({ status: "accepted" }).where(mine),
  ]);
}

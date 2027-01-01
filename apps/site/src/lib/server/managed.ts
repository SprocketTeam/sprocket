import type { OrgRole } from "@sprocket/course";
import { and, count, eq, isNotNull, isNull, or, sql } from "void/db";
import {
  account,
  guardian,
  invitation,
  managedAccount,
  member,
  organization,
  orgTeam,
  orgTeamMember,
  parentLink,
  passkey,
  session,
  ssoProvider,
  twoFactor,
  user,
  verification,
} from "../../../db/schema.ts";
import { roleOf } from "../account/org.ts";
import {
  GRACE_DAYS,
  JOIN_NOTICE,
  openest,
  readApprovers,
  readLeaving,
  runs,
  UNANSWERED_DAYS,
  type Approvers,
  type Leaving,
} from "../organizations/managed.ts";
import { PageError } from "../pageError.ts";
import { answerFor, birthMonth, thisMonth, type AgeAnswer } from "./age.ts";
import { tidyEmail } from "./bansIdentity.ts";
import { teenFrom } from "./childAccounts.ts";
import type { Mail } from "./email.ts";
import { takeTurn } from "./follows.ts";
import {
  among,
  domainOf,
  givesCourses,
  insertFrom,
  mustBeIn,
  mustRun,
  verifiedDomains,
  within,
  type Org,
  type OrgDatabase,
} from "./orgAccess.ts";
import { hashOf } from "./secrets.ts";

// Accounts that an organization manages (ADR 0109). A row in `managed_account` is in one of these:
// managed (no `leftAt`), leaving (`leftAt`, in the grace period), or personal again (`personalAt`).

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

type Row = typeof managedAccount.$inferSelect;

export interface Managed extends Row {
  /** Their time ended, and nobody turned the account into a personal one yet. */
  leaving: boolean;
  /** Whether it can become personal, after anything that an admin does meanwhile. */
  rule: Leaving;
  /** When it's deleted, or null for one that never is. */
  deleted: number | null;
}

export async function managedOf(
  db: Pick<OrgDatabase, "select">,
  userId: string,
): Promise<Managed | null> {
  const [found] = await db
    .select({ row: managedAccount, now: organization.leaving, name: organization.name })
    .from(managedAccount)
    .leftJoin(organization, eq(organization.id, managedAccount.organizationId))
    .where(eq(managedAccount.userId, userId));
  if (!found) return null;
  const { row, now, name } = found;
  const leaving = !!row.leftAt && !row.personalAt;
  return {
    ...row,
    organizationName: name ?? row.organizationName,
    leaving,
    // An account that was someone's own stays theirs, whatever the organization picked.
    rule: row.origin === "personal" ? "allowed" : openest(row.policy, now),
    deleted: leaving && row.deleteAt ? row.deleteAt.getTime() + waits(row) : null,
  };
}

/** The organization that made the account, while the account's email is on its domain and not the person's. */
export async function emailManagedBy(db: Pick<OrgDatabase, "select">, userId: string) {
  const row = await managedOf(db, userId);
  return row?.origin === "organization" && !row.personalAt ? row.organizationName : null;
}

const waits = (row: Pick<Row, "request">) => (row.request === "asked" ? UNANSWERED_DAYS * DAY : 0);

/** Someone's age as far as Sprocket knows it. Null is treated as under 13. */
export type KnownAge = "adult" | "teen" | "under" | null;

/** From a stored answer, so it changes by itself as they grow. */
export function ageNow(
  ageGroup: string | null,
  { ageAnswer, adultFrom }: Pick<Row, "ageAnswer" | "adultFrom">,
  now: number,
): KnownAge {
  if (ageGroup === "adult" || ageGroup === "teen") return ageGroup;
  if (ageAnswer === "adult") return "adult";
  if (ageAnswer !== "under18" || !adultFrom) return null;
  const month = thisMonth(new Date(now));
  if (adultFrom <= month) return "adult";
  return teenFrom(adultFrom) <= month ? "teen" : "under";
}

/** Better Auth's own answer for a link that isn't theirs is the same as for one that doesn't exist. */
export async function invitationFor(
  db: Pick<OrgDatabase, "select">,
  email: string,
  id: string,
  now = Date.now(),
) {
  const [row] = await db
    .select({ invite: invitation, org: organization })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.organizationId))
    .where(eq(invitation.id, id));
  return row &&
    row.invite.status === "pending" &&
    row.invite.expiresAt.getTime() > now &&
    row.invite.email.toLowerCase() === email.toLowerCase()
    ? { org: row.org, role: roleOf(row.invite.role) }
    : null;
}

export interface Joining {
  /** The notice they read, for an account that the organization will manage. */
  agreed: unknown;
  /** The age screen's answer, for an account without one. */
  age: AgeAnswer | undefined;
  /** Hides what they shared. False when the studio didn't. */
  pause: (userId: string) => Promise<boolean>;
}

/** An owner's own account stays personal: they run the organization, so nobody else is there to manage it. */
export const isManagedRole = (role: OrgRole) => role !== "owner";

export async function joinOrganization(
  db: OrgDatabase,
  me: string,
  invitationId: string,
  { agreed, age, pause }: Joining,
  now = Date.now(),
): Promise<string> {
  const [person] = await db.select().from(user).where(eq(user.id, me));
  const found = person && (await invitationFor(db, person.email, invitationId, now));
  if (!person || !found) throw new PageError(404, "This invitation isn't there anymore.");
  const { org, role } = found;
  if (person.ageGroup === "child") throw new PageError(403, "This account can't do that.");
  if (!person.emailVerified) throw new PageError(403, "Verify your email in Account first.");
  const [there] = await db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.organizationId, org.id), eq(member.userId, me)));
  if (there) throw new PageError(409, `You're in ${org.name} already.`);
  const managed = await managedOf(db, me);
  if (managed && !managed.personalAt)
    throw new PageError(
      409,
      managed.leaving
        ? "Make your account personal first. You can do that in Account."
        : `${managed.organizationName} manages your account. Leave it first.`,
    );
  const manage = isManagedRole(role);
  if (manage && agreed !== JOIN_NOTICE)
    throw new PageError(400, "Confirm that the organization will manage your account.");
  let known: { ageGroup: string; adultFrom?: string | null; name?: string; image?: null } | null =
    null;
  if (manage && !person.ageGroup) {
    if (age?.verdict === "adult") known = { ageGroup: "adult" };
    else if (age?.verdict === "teen")
      known = { ageGroup: "teen", adultFrom: age.adultFrom ?? null, name: "", image: null };
    else
      throw new PageError(
        403,
        age ? "Ask the organization to make you an account." : "Enter when you were born first.",
      );
  }
  const hides = role === "member";
  if (hides && !(await pause(me)))
    throw new PageError(503, "Couldn't reach Sprocket Studio. Try again.");
  const taken = await db
    .update(invitation)
    .set({ status: "accepted" })
    .where(and(eq(invitation.id, invitationId), eq(invitation.status, "pending")))
    .returning({ id: invitation.id });
  if (!taken.length) throw new PageError(404, "This invitation isn't there anymore.");
  const at = new Date(now);
  const fresh = {
    organizationId: org.id,
    organizationName: org.name,
    origin: "personal",
    noticeVersion: JOIN_NOTICE,
    agreedAt: at,
    createdAt: at,
    ...EMPTY,
    sharesPaused: hides,
  };
  try {
    await db.batch([
      db.insert(member).values({
        id: crypto.randomUUID(),
        organizationId: org.id,
        userId: me,
        role,
        createdAt: at,
      }),
      ...(manage
        ? [
            db
              .insert(managedAccount)
              .values({ userId: me, ...fresh })
              .onConflictDoUpdate({ target: managedAccount.userId, set: fresh }),
            db.delete(parentLink).where(or(eq(parentLink.userId, me), eq(parentLink.parentId, me))),
          ]
        : []),
      ...(known ? [db.update(user).set(known).where(eq(user.id, me))] : []),
    ]);
  } catch (error) {
    await db.update(invitation).set({ status: "pending" }).where(eq(invitation.id, invitationId));
    throw error;
  }
  return org.slug;
}

/** Everything about leaving, for a row that starts again. */
const EMPTY = {
  endsAt: null,
  endMailedAt: null,
  leftAt: null,
  deleteAt: null,
  policy: null,
  courses: false,
  personalAt: null,
  mailed: 0,
  mailedAt: null,
  request: null,
  requestedAt: null,
  answeredBy: null,
} satisfies Partial<Row>;

/**
 * Ends these people's time in an organization, in one transaction: they stop being members, their
 * sessions end, and the grace period starts. An account that was someone's own is personal at once.
 */
export async function endMembership(
  db: OrgDatabase,
  org: Org,
  /** Everyone, without it. */
  ids?: string[],
  now = Date.now(),
) {
  const at = new Date(now);
  const until = new Date(now + GRACE_DAYS * DAY);
  const courses = givesCourses(org);
  const them = db
    .select({ id: member.userId })
    .from(member)
    .where(and(eq(member.organizationId, org.id), ids && among(member.userId, ids)));
  // Nobody is left to answer when all of it closes.
  const rule = readLeaving(org.leaving);
  const policy = !ids && rule === "request" ? "allowed" : rule;
  const here = and(
    eq(managedAccount.organizationId, org.id),
    isNull(managedAccount.leftAt),
    sql`${managedAccount.userId} in ${them}`,
  );
  await db.batch([
    // Someone without a row was never managed, and only keeps the courses.
    insertFrom(
      db,
      managedAccount,
      {
        userId: member.userId,
        organizationId: org.id,
        organizationName: org.name,
        origin: "personal",
        createdAt: member.createdAt,
      },
      sql`from ${member} where ${member.organizationId} = ${org.id} and ${member.userId} in ${them}`,
    ).onConflictDoNothing(),
    db.delete(account).where(
      and(
        sql`${account.userId} in (select ${managedAccount.userId} from ${managedAccount}
          where ${here} and ${managedAccount.origin} = 'personal')`,
        sql`${account.providerId} in (select ${ssoProvider.providerId} from ${ssoProvider}
          where ${ssoProvider.organizationId} = ${org.id})`,
      ),
    ),
    db
      .update(managedAccount)
      .set({
        endsAt: null,
        endMailedAt: null,
        leftAt: at,
        deleteAt: until,
        policy,
        courses,
        personalAt: sql`case when ${managedAccount.origin} = 'personal' then ${now} end`,
        mailed: 0,
        mailedAt: null,
      })
      .where(here),
    db
      .delete(orgTeamMember)
      .where(
        and(
          sql`${orgTeamMember.teamId} in (select ${orgTeam.id} from ${orgTeam} where ${orgTeam.organizationId} = ${org.id})`,
          sql`${orgTeamMember.userId} in ${them}`,
        ),
      ),
    db.delete(session).where(sql`${session.userId} in ${them}`),
    // Last, because the others look here for who it's about.
    db
      .delete(member)
      .where(and(eq(member.organizationId, org.id), ids && among(member.userId, ids))),
  ]);
}

async function ownersOf(db: OrgDatabase, organizationId: string) {
  const [row] = await db
    .select({ n: count() })
    .from(member)
    .where(and(eq(member.organizationId, organizationId), eq(member.role, "owner")));
  return row?.n ?? 0;
}

/** The name of an organization that would have no owner without this person, if there is one. */
export async function onlyOwnerOf(db: Pick<OrgDatabase, "select">, userId: string) {
  const [row] = await db
    .select({ name: organization.name })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(
      and(
        eq(member.userId, userId),
        eq(member.role, "owner"),
        sql`not exists (select 1 from ${member} as other where other.organization_id = ${organization.id}
          and other.role = 'owner' and other.user_id <> ${userId})`,
      ),
    )
    .limit(1);
  return row?.name ?? null;
}

const LAST_OWNER = "The organization needs an owner. Make someone else one first, or delete it.";

/** The people in the list who are in the organization and whom `me` may change. */
async function changeable(
  db: OrgDatabase,
  { org, role }: { org: Org; role: OrgRole },
  me: string,
  ids: string[],
) {
  const rows = await db
    .select({ id: member.userId, role: member.role })
    .from(member)
    .where(and(eq(member.organizationId, org.id), among(member.userId, ids)));
  if (!rows.length) throw new PageError(404, "Pick people in the organization.");
  if (rows.some(({ id }) => id === me)) throw new PageError(409, "You can't do this to yourself.");
  if (role !== "owner" && rows.some((row) => row.role === "owner"))
    throw new PageError(403, "Only an owner can change another owner.");
  return rows.map(({ id }) => id);
}

export async function removePeople(
  db: OrgDatabase,
  me: string,
  organizationId: string,
  ids: string[],
  now = Date.now(),
) {
  const mine = await mustRun(db, organizationId, me);
  const them = await changeable(db, mine, me, ids);
  await endMembership(db, mine.org, them, now);
  return them;
}

/** Only for an account that was someone's own. One that the organization made ends when an admin says so. */
export async function leaveOrganization(
  db: OrgDatabase,
  me: string,
  organizationId: string,
  now = Date.now(),
) {
  const { org, role } = await mustBeIn(db, organizationId, me);
  const managed = await managedOf(db, me);
  if (managed?.organizationId === org.id && managed.origin === "organization")
    throw new PageError(
      403,
      `${org.name} made this account. Ask an admin to end your time in the organization.`,
    );
  if (role === "owner" && (await ownersOf(db, org.id)) < 2) throw new PageError(409, LAST_OWNER);
  await endMembership(db, org, [me], now);
}

/** For someone removed by mistake, until the account is personal or deleted. */
export async function putBack(
  db: OrgDatabase,
  me: string,
  organizationId: string,
  userId: string,
  now = Date.now(),
) {
  const { org } = await mustRun(db, organizationId, me);
  const back = await db
    .update(managedAccount)
    .set(EMPTY)
    .where(
      and(
        eq(managedAccount.userId, userId),
        eq(managedAccount.organizationId, org.id),
        eq(managedAccount.origin, "organization"),
        isNotNull(managedAccount.leftAt),
        isNull(managedAccount.personalAt),
      ),
    )
    .returning({ id: managedAccount.userId });
  if (!back.length) throw new PageError(404, "This account isn't leaving anymore.");
  await db.insert(member).values({
    id: crypto.randomUUID(),
    organizationId: org.id,
    userId,
    role: "member",
    createdAt: new Date(now),
  });
}

const MOST_YEARS = 10;

/** The last day of these people's time, like "2027-06-30", or null for no end. The daily job ends it after that day. */
export async function setEndDate(
  db: OrgDatabase,
  me: string,
  organizationId: string,
  ids: string[],
  day: string | null,
  now = Date.now(),
) {
  const mine = await mustRun(db, organizationId, me);
  let endsAt: Date | null = null;
  if (day !== null) {
    const last = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) : NaN;
    // Not one that JavaScript moves to the next month, like February 30.
    if (Number.isNaN(last) || new Date(last).toISOString().slice(0, 10) !== day)
      throw new PageError(400, "Pick a day.");
    if (last + DAY <= now) throw new PageError(400, "Pick a day that isn't over.");
    if (last > now + MOST_YEARS * 365 * DAY)
      throw new PageError(400, `Pick a day in the next ${MOST_YEARS} years.`);
    endsAt = new Date(last + DAY);
  }
  const them = await changeable(db, mine, me, ids);
  const set = await db
    .update(managedAccount)
    .set({ endsAt, endMailedAt: null })
    .where(
      and(
        eq(managedAccount.organizationId, organizationId),
        isNull(managedAccount.leftAt),
        among(managedAccount.userId, them),
      ),
    )
    .returning({ id: managedAccount.userId });
  if (!set.length) throw new PageError(409, "An owner's own account has no end date.");
}

/** A name goes with the choice, so nothing is saved for a value that the page didn't have. */
export async function setOrgRules(
  db: OrgDatabase,
  me: string,
  organizationId: string,
  rules: {
    leaving: Leaving;
    leavingBy: Approvers;
    memberTeams: boolean;
    usernameSignIn: boolean;
  },
) {
  await mustRun(db, organizationId, me);
  await db.update(organization).set(rules).where(eq(organization.id, organizationId));
}

/** Everyone's time ends, and then the organization is gone. Its teams have to be gone already. */
export async function closeOrganization(
  db: OrgDatabase,
  me: string,
  organizationId: string,
  now = Date.now(),
) {
  const { org, role } = await mustBeIn(db, organizationId, me);
  if (role !== "owner") throw new PageError(403, "Only an owner can delete the organization.");
  await endMembership(db, org, undefined, now);
  const sso = db
    .select({ id: ssoProvider.providerId })
    .from(ssoProvider)
    .where(eq(ssoProvider.organizationId, org.id));
  await db.batch([
    // Someone who left before this waits for an answer that nobody can give now.
    db
      .update(managedAccount)
      .set({ policy: "allowed" })
      .where(and(eq(managedAccount.organizationId, org.id), eq(managedAccount.policy, "request"))),
    db.delete(account).where(sql`${account.providerId} in ${sso}`),
    db.delete(organization).where(eq(organization.id, org.id)),
  ]);
}

// What the person does.

async function mustBeManaged(db: OrgDatabase, me: string) {
  const row = await managedOf(db, me);
  if (!row || row.personalAt || row.origin !== "organization")
    throw new PageError(409, "Your account is personal already.");
  return row;
}

/** Whether they may ask now: while leaving, or once they know when their time ends. */
const mayAsk = (row: Managed) =>
  row.rule === "request" &&
  row.request !== "approved" &&
  row.request !== "asked" &&
  (row.leaving || !!row.endsAt);

export async function askToKeep(db: OrgDatabase, me: string, now = Date.now()) {
  const row = await mustBeManaged(db, me);
  if (!mayAsk(row))
    throw new PageError(409, "You can't ask for this now. Refresh the page to see why.");
  if (!(await takeTurn(db, me, "org-request", 2, now)))
    throw new PageError(429, "You asked too many times today. Try again tomorrow.");
  await db
    .update(managedAccount)
    .set({ request: "asked", requestedAt: new Date(now), answeredBy: null })
    .where(and(eq(managedAccount.userId, me), isNull(managedAccount.personalAt)));
}

/** Admins, and instructors when the organization lets them. */
export async function answerAsk(
  db: OrgDatabase,
  me: string,
  organizationId: string,
  userId: string,
  approve: boolean,
) {
  const { org, role } = await mustBeIn(db, organizationId, me);
  if (!mayApprove(org, role)) throw new PageError(403, "You can't answer requests.");
  if (userId === me) throw new PageError(403, "Someone else has to answer yours.");
  const done = await db
    .update(managedAccount)
    .set({ request: approve ? "approved" : "refused", answeredBy: me })
    .where(
      and(
        eq(managedAccount.userId, userId),
        eq(managedAccount.organizationId, org.id),
        eq(managedAccount.request, "asked"),
        isNull(managedAccount.personalAt),
      ),
    )
    .returning({ id: managedAccount.userId });
  if (!done.length) throw new PageError(404, "This request isn't there anymore.");
}

export const mayApprove = (org: Pick<Org, "leavingBy">, role: OrgRole) =>
  runs(role) || (role === "instructor" && readApprovers(org.leavingBy) === "instructors");

/** The first answer stays, or someone could try another year. */
export async function answerAge(db: OrgDatabase, me: string, born: unknown, now = Date.now()) {
  await mustBeManaged(db, me);
  const today = new Date(now);
  const month = birthMonth(born, today);
  if (!month) throw new PageError(400, "Enter the month and year you were born.");
  const { verdict, adultFrom = null } = answerFor(month.year, month.month, today);
  await db
    .update(managedAccount)
    .set({ ageAnswer: verdict === "adult" ? "adult" : "under18", adultFrom })
    .where(and(eq(managedAccount.userId, me), isNull(managedAccount.ageAnswer)));
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODES_A_DAY = 5;
const TRIES = 5;
const codeKey = (userId: string) => `personal-email:${userId}`;

export interface PersonalEmailWorld {
  send: (mail: Mail) => Promise<void>;
  /** Whether nobody may sign up with it, after a ban. */
  refused: (email: string) => Promise<boolean>;
}

const newCode = () =>
  String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, "0");

/**
 * Sends a code to an address of their own. The answer never says that the address has an account:
 * only its inbox learns that.
 */
export async function sendPersonalCode(
  db: OrgDatabase,
  me: string,
  typed: string,
  { send, refused }: PersonalEmailWorld,
  now = Date.now(),
) {
  const row = await mustBeManaged(db, me);
  if (row.rule === "off" && row.request !== "approved")
    throw new PageError(403, "This account can't become a personal one.");
  const [person] = await db.select().from(user).where(eq(user.id, me));
  const age = ageNow(person!.ageGroup, row, now);
  // Someone under 13 never gives an email of their own, only their parent's (`parentProblem`).
  if (age !== "adult" && age !== "teen")
    throw new PageError(403, "Enter when you were born first. Under 13, a parent has to agree.");
  const email = typed.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 320) throw new PageError(400, "Enter an email address.");
  const host = domainOf(email);
  const taken = [domainOf(person!.email), ...(await verifiedDomains(db))];
  if (host.endsWith(".invalid") || taken.some((domain) => within(host, domain)))
    throw new PageError(400, "Use an email that doesn't belong to an organization.");
  if (await refused(email)) throw new PageError(403, "This email can't be used.");
  if (
    !(await takeTurn(db, me, "personal-email", CODES_A_DAY, now)) ||
    !(await takeTurn(db, await hashOf(email), "personal-email-to", CODES_A_DAY, now))
  )
    throw new PageError(429, "We sent a few codes already. Try again tomorrow.");
  const [other] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
  const code = newCode();
  const at = new Date(now);
  await db.batch([
    db.delete(verification).where(eq(verification.identifier, codeKey(me))),
    db.insert(verification).values({
      id: crypto.randomUUID(),
      identifier: codeKey(me),
      // For an address with an account, no code is right.
      value: JSON.stringify({
        email,
        code: other ? "" : await hashOf(`${me}:${email}:${code}`),
        tries: 0,
      }),
      expiresAt: new Date(now + HOUR),
      createdAt: at,
      updatedAt: at,
    }),
  ]);
  await send({
    kind: "verify",
    to: email,
    subject: other ? "You have a Sprocket account already" : `${code} is your Sprocket code`,
    text: other
      ? `Someone wanted to use this email for another Sprocket account. It has an account already, so it can't be used for a second one. If that was you, use another email. Otherwise, ignore this one.`
      : `The Sprocket account "${person!.username}" wants to use this email address for signing in.

Your code: ${code}

It works for an hour. Never give it to anyone else. If this wasn't you, ignore this email.`,
  });
}

export async function confirmPersonalCode(
  db: OrgDatabase,
  me: string,
  typed: string,
  now = Date.now(),
) {
  await mustBeManaged(db, me);
  // Counted before it's compared, so many tries at once get no more than one after another.
  const [row] = await db
    .update(verification)
    .set({
      value: sql`json_set(${verification.value}, '$.tries', json_extract(${verification.value}, '$.tries') + 1)`,
    })
    .where(
      and(
        eq(verification.identifier, codeKey(me)),
        sql`${verification.expiresAt} > ${now}`,
        sql`json_extract(${verification.value}, '$.tries') < ${TRIES}`,
      ),
    )
    .returning({ value: verification.value });
  if (!row) throw new PageError(400, "That code doesn't work anymore. Get a new one.");
  const { email, code } = JSON.parse(row.value) as { email: string; code: string };
  if (!code || code !== (await hashOf(`${me}:${email}:${typed.trim()}`)))
    throw new PageError(400, "That code isn't right.");
  await db.batch([
    db.update(managedAccount).set({ personalEmail: email }).where(eq(managedAccount.userId, me)),
    db.delete(verification).where(eq(verification.identifier, codeKey(me))),
  ]);
}

/** What still has to happen before the account can be personal, in the order a page asks for it. */
export type Step =
  | "time"
  | "off"
  | "ask"
  | "waiting"
  | "refused"
  | "age"
  | "parent"
  | "email"
  | "ready";

export function nextStep(row: Managed, ageGroup: string | null, now: number): Step {
  const free = row.rule === "allowed" || row.request === "approved";
  if (!free && row.rule === "off") return "off";
  if (!free && row.request === "asked") return "waiting";
  if (!free && row.request === "refused") return "refused";
  if (!free) return row.leaving || row.endsAt ? "ask" : "time";
  const age = ageNow(ageGroup, row, now);
  if (age === null) return "age";
  if (age === "under") return row.leaving ? "parent" : "time";
  if (!row.personalEmail) return "email";
  return row.leaving ? "ready" : "time";
}

/**
 * Why an address can't be the parent's or guardian's of someone who leaves, if it can't. It can't
 * show whose inbox it is, so it only stops the ones that are plainly somebody else's.
 */
export async function parentProblem(
  db: Pick<OrgDatabase, "select">,
  me: string,
  email: string,
): Promise<string | null> {
  const wrong = "Use a parent's or guardian's email.";
  const [person] = await db.select({ email: user.email }).from(user).where(eq(user.id, me));
  if (!person || tidyEmail(person.email) === tidyEmail(email)) return wrong;
  const host = domainOf(email);
  const taken = [domainOf(person.email), ...(await verifiedDomains(db))];
  if (taken.some((domain) => within(host, domain)))
    return "Use an email that doesn't belong to an organization.";
  const [theirs] = await db
    .select({ ageGroup: user.ageGroup, managed: managedAccount.userId })
    .from(user)
    .leftJoin(managedAccount, eq(managedAccount.userId, user.id))
    .where(eq(user.email, email));
  // Without an age, an account that an organization manages can be another child's.
  if (theirs && theirs.ageGroup !== "adult" && (theirs.ageGroup || theirs.managed)) return wrong;
  const [students] = await db
    .select({ id: managedAccount.userId })
    .from(managedAccount)
    .where(eq(managedAccount.personalEmail, email));
  return students ? wrong : null;
}

/** What a parent is asked about: someone under 13 whose time ended, or null when nothing can be asked now. */
export async function childLeaving(db: Pick<OrgDatabase, "select">, me: string, now = Date.now()) {
  const row = await managedOf(db, me);
  const [person] = await db
    .select({ ageGroup: user.ageGroup, username: user.username })
    .from(user)
    .where(eq(user.id, me));
  if (!row || row.personalAt || row.origin !== "organization" || !person?.username) return null;
  if (nextStep(row, person.ageGroup, now) !== "parent" || !row.adultFrom) return null;
  return {
    username: person.username,
    adultFrom: row.adultFrom,
    organization: row.organizationName,
  };
}

/** `hash` is the password's. */
const newPassword = (
  db: OrgDatabase,
  userId: string,
  hash: string,
  now: number,
  when: ReturnType<typeof sql>,
) =>
  insertFrom(
    db,
    account,
    {
      id: crypto.randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: hash,
      createdAt: now,
      updatedAt: now,
    },
    sql`where ${when}`,
  );

const TOO_LATE = "Your account can't change now. Refresh the page to see why.";

/**
 * The account becomes personal: the same account with another email, and no way in that the
 * organization had or made. Without a new password, the passkeys they have are the only way in.
 */
export async function makePersonal(
  db: OrgDatabase,
  me: string,
  {
    password,
    refused,
  }: {
    /** Hashed. */
    password: string | null;
    refused: PersonalEmailWorld["refused"];
  },
  now = Date.now(),
) {
  const row = await mustBeManaged(db, me);
  const [person] = await db.select().from(user).where(eq(user.id, me));
  if (!person || nextStep(row, person.ageGroup, now) !== "ready")
    throw new PageError(409, TOO_LATE);
  const email = row.personalEmail!;
  if (await refused(email)) throw new PageError(403, "This email can't be used.");
  if (!password) {
    const [keys] = await db.select({ n: count() }).from(passkey).where(eq(passkey.userId, me));
    if (!keys?.n) throw new PageError(400, "Set a password, or add a passkey first.");
  }
  const at = new Date(now);
  const age = ageNow(person.ageGroup, row, now);
  // Each statement asks this again, so nothing happens when an admin put them back just now.
  const mine = sql`exists (select 1 from ${managedAccount} where ${managedAccount.userId} = ${me}
    and ${managedAccount.leftAt} is not null and ${managedAccount.personalAt} is null
    and ${managedAccount.personalEmail} = ${email})
    and not exists (select 1 from ${user} as other where other.email = ${email} and other.id <> ${me})`;
  const moved = sql`exists (select 1 from ${user} where ${user.id} = ${me} and ${user.email} = ${email})`;
  const [changed] = await db.batch([
    db
      .update(user)
      .set({
        email,
        emailVerified: true,
        twoFactorEnabled: false,
        ageGroup: age,
        updatedAt: at,
        ...(age === "teen" && {
          name: "",
          image: null,
          adultFrom: row.adultFrom ?? person.adultFrom,
        }),
      })
      .where(and(eq(user.id, me), mine))
      .returning({ id: user.id }),
    // The organization's single sign-on, and also a password or a Google account that it gave them.
    db.delete(account).where(and(eq(account.userId, me), moved)),
    db.delete(twoFactor).where(and(eq(twoFactor.userId, me), moved)),
    db.delete(session).where(and(eq(session.userId, me), moved)),
    ...(password ? [newPassword(db, me, password, now, moved)] : []),
    db
      .update(managedAccount)
      .set({ personalAt: at, personalEmail: null, ageAnswer: null, adultFrom: null })
      .where(and(eq(managedAccount.userId, me), moved)),
  ]);
  if (!changed.length) throw new PageError(409, TOO_LATE);
}

/**
 * The same for someone under 13, after their parent allowed it (ADR 0079). It has a username and a
 * password, and the parent's email in `guardian`, like every child's account.
 */
export async function makeChilds(
  db: OrgDatabase,
  userId: string,
  consent: {
    password: string;
    adultFrom: string;
    guardian: { email: string; tokenHash: string; noticeVersion: string };
  },
  now = Date.now(),
): Promise<boolean> {
  if (!(await childLeaving(db, userId, now))) return false;
  const at = new Date(now);
  const email = `${crypto.randomUUID()}@child.invalid`;
  const moved = sql`exists (select 1 from ${user} where ${user.id} = ${userId} and ${user.email} = ${email})`;
  const [changed] = await db.batch([
    db
      .update(user)
      .set({
        email,
        emailVerified: false,
        name: "",
        image: null,
        ageGroup: "child",
        adultFrom: consent.adultFrom,
        twoFactorEnabled: false,
        usernameSignIn: false,
        profile: null,
        updatedAt: at,
      })
      .where(
        and(
          eq(user.id, userId),
          sql`exists (select 1 from ${managedAccount} where ${managedAccount.userId} = ${userId}
            and ${managedAccount.leftAt} is not null and ${managedAccount.personalAt} is null)`,
        ),
      )
      .returning({ id: user.id }),
    db.delete(account).where(and(eq(account.userId, userId), moved)),
    db.delete(passkey).where(and(eq(passkey.userId, userId), moved)),
    db.delete(twoFactor).where(and(eq(twoFactor.userId, userId), moved)),
    db.delete(session).where(and(eq(session.userId, userId), moved)),
    newPassword(db, userId, consent.password, now, moved),
    insertFrom(
      db,
      guardian,
      { id: crypto.randomUUID(), userId, ...consent.guardian, agreedAt: now },
      sql`where ${moved}`,
    ),
    db
      .update(managedAccount)
      .set({ personalAt: at, personalEmail: null, ageAnswer: null, adultFrom: null })
      .where(and(eq(managedAccount.userId, userId), moved)),
  ]);
  return changed.length > 0;
}

/** Someone who left, by the account's email or the one they added for this. They can set a password without having one. */
export async function leavingByEmail(db: Pick<OrgDatabase, "select">, email: string) {
  const [row] = await db
    .select({ id: user.id })
    .from(managedAccount)
    .innerJoin(user, eq(user.id, managedAccount.userId))
    .where(
      and(
        isNotNull(managedAccount.leftAt),
        isNull(managedAccount.personalAt),
        sql`(${user.email} = ${email} or ${managedAccount.personalEmail} = ${email})`,
      ),
    );
  return row?.id ?? null;
}

/** For Download My Data. */
export async function managedData(db: Pick<OrgDatabase, "select">, userId: string) {
  const row = await managedOf(db, userId);
  if (!row) return null;
  const day = (at: Date | null) => at?.toISOString() ?? null;
  return {
    organization: row.organizationName,
    madeByOrganization: row.origin === "organization",
    since: day(row.createdAt),
    agreed: day(row.agreedAt),
    ends: day(row.endsAt),
    left: day(row.leftAt),
    personalSince: day(row.personalAt),
    personalEmail: row.personalEmail,
    request: row.request,
    asked: day(row.requestedAt),
  };
}

/** The organization whose teams have work that they may take a copy of. */
export async function mayCopyFrom(db: Pick<OrgDatabase, "select">, userId: string) {
  const row = await managedOf(db, userId);
  if (!row?.organizationId) return null;
  if (row.deleteAt && row.deleteAt.getTime() <= Date.now()) return null;
  return row.rule === "allowed" || row.request === "approved" ? row.organizationId : null;
}

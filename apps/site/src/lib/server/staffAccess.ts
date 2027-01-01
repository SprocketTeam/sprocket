import { and, eq, exists, inArray, ne, sql } from "void/db";
import { alias } from "void/schema-d1";
import { member, organization, staffMember, user } from "../../../db/schema.ts";
import { tidyUsername } from "../account/username.ts";
import { PageError } from "../pageError.ts";
import {
  may,
  readRole,
  STAFF_ROLES,
  type StaffAccess,
  type StaffNeed,
  type StaffRole,
} from "../staff/permissions.ts";
import type { OrgDatabase as Database } from "./orgAccess.ts";

// Staff are the people in the Sprocket Team organization, and `staff_member` has their roles. A role
// counts only with that membership, so leaving the organization ends it. Joining it from an
// invitation gives no role: only elevated staff do, here. While nobody is elevated, everyone in
// `STAFF_EMAILS` whose email is verified is, so there's always a way in. `wayIn` is that list, in
// lowercase.

export interface Person {
  id: string;
  email: string;
  emailVerified: boolean;
}

const isTeam = sql`exists (select 1 from ${organization} where ${organization.id} = ${member.organizationId} and ${organization.staffTeam} = 1)`;

/** The membership that a role goes with. */
const itsMember = and(
  eq(member.id, staffMember.memberId),
  eq(member.userId, staffMember.userId),
  isTeam,
);
const inTeam = (db: Pick<Database, "select">) =>
  exists(
    db
      .select({ one: sql`1` })
      .from(member)
      .where(itsMember),
  );
const staffRow = (db: Pick<Database, "select">, userId: string) =>
  db
    .select({ id: staffMember.userId, role: staffMember.role })
    .from(staffMember)
    .innerJoin(member, itsMember)
    .where(eq(staffMember.userId, userId));
const anyElevated = (db: Pick<Database, "select">) =>
  db
    .select({ id: staffMember.userId })
    .from(staffMember)
    .innerJoin(member, itsMember)
    .where(eq(staffMember.role, "elevated"))
    .limit(1);
/** What someone is in the organization. Only an owner can change who is in it. */
const orgRole = (role: StaffRole) => (role === "elevated" ? "owner" : "instructor");
const roleOf = (saved: string): StaffRole => readRole(saved) ?? "support";
const rank = (role: StaffRole) => STAFF_ROLES.findIndex(({ value }) => value === role);

/** Null for someone who isn't staff. */
export async function staffAccess(
  db: Pick<Database, "select">,
  person: Person | null | undefined,
  wayIn: string[],
): Promise<StaffAccess | null> {
  if (!person) return null;
  const [mine] = await staffRow(db, person.id);
  if (mine?.role === "elevated") return { role: "elevated" };
  if (person.emailVerified && wayIn.includes(person.email.toLowerCase())) {
    const [anyone] = await anyElevated(db);
    if (!anyone) return { role: "elevated" };
  }
  return mine ? { role: roleOf(mine.role) } : null;
}

const listed = {
  userId: user.id,
  username: user.username,
  name: user.name,
  email: user.email,
  role: staffMember.role,
};

/** Everyone who is staff now, by role. */
export async function staffList(db: Pick<Database, "select">, wayIn: string[]) {
  const rows = await db
    .select(listed)
    .from(staffMember)
    .innerJoin(member, itsMember)
    .innerJoin(user, eq(user.id, staffMember.userId));
  const people = rows.map(({ role, ...row }) => ({
    ...row,
    username: row.username ?? "",
    role: roleOf(role),
  }));
  if (!people.some(({ role }) => role === "elevated") && wayIn.length) {
    const first = await firstOnes(db, wayIn);
    for (const { userId, username, name, email } of first) {
      const there = people.find((person) => person.userId === userId);
      if (there) there.role = "elevated";
      else
        people.push({
          userId,
          username: username ?? "",
          name,
          email,
          role: "elevated",
        });
    }
  }
  return people.toSorted(
    (a, b) => rank(a.role) - rank(b.role) || a.username.localeCompare(b.username),
  );
}

export type ListedStaff = Awaited<ReturnType<typeof staffList>>[number];

const firstOnes = (db: Pick<Database, "select">, wayIn: string[]) =>
  db
    .select({ userId: user.id, username: user.username, name: user.name, email: user.email })
    .from(user)
    .where(and(eq(user.emailVerified, true), inArray(sql`lower(${user.email})`, wayIn)));

/** Before the first change, so nobody who was staff through the setting stops being it. */
async function keepFirstOnes(db: Database, wayIn: string[], now: number) {
  const [anyone] = await anyElevated(db);
  if (anyone || !wayIn.length) return;
  for (const { userId } of await firstOnes(db, wayIn))
    await join(db, userId, "elevated", null, now);
}

async function teamId(db: Database, at: Date): Promise<string> {
  const find = () =>
    db
      .select({ id: organization.id })
      .from(organization)
      .where(eq(organization.staffTeam, true))
      .limit(1);
  const [there] = await find();
  if (there) return there.id;
  // Someone else's organization can have the first address.
  for (const slug of ["sprocket-team", `sprocket-team-${crypto.randomUUID().slice(0, 8)}`]) {
    const [made] = await db
      .insert(organization)
      .values({
        id: crypto.randomUUID(),
        name: "Sprocket Team",
        slug,
        status: "approved",
        switching: true,
        staffTeam: true,
        createdAt: at,
      })
      .onConflictDoNothing()
      .returning({ id: organization.id });
    if (made) return made.id;
  }
  throw new PageError(500, "Couldn't make the Sprocket Team organization.");
}

/** Puts someone in the organization with a role, and makes the organization if it isn't there. */
async function join(
  db: Database,
  userId: string,
  role: StaffRole,
  addedBy: string | null,
  now: number,
) {
  const at = new Date(now);
  const organizationId = await teamId(db, at);
  const [joined] = await db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.organizationId, organizationId), eq(member.userId, userId)));
  const memberId = joined?.id ?? crypto.randomUUID();
  await db.batch([
    joined
      ? db
          .update(member)
          .set({ role: orgRole(role) })
          .where(eq(member.id, memberId))
      : db.insert(member).values({
          id: memberId,
          organizationId,
          userId,
          role: orgRole(role),
          createdAt: at,
        }),
    db
      .insert(staffMember)
      .values({ userId, memberId, role, addedBy, createdAt: at })
      .onConflictDoUpdate({
        target: staffMember.userId,
        set: { memberId, role, addedBy, createdAt: at },
      }),
  ]);
}

async function mustBeElevated(db: Database, me: Person, wayIn: string[]) {
  if (!may(await staffAccess(db, me, wayIn), "elevated"))
    throw new PageError(404, "There's nothing here.");
}

const other = alias(staffMember, "other");
const otherMember = alias(member, "other_member");

/** The change itself says no, so two at once can't take away the last ones. */
const notLast = (db: Pick<Database, "select">, userId: string) =>
  exists(
    db
      .select({ one: sql`1` })
      .from(other)
      .innerJoin(
        otherMember,
        and(
          eq(otherMember.id, other.memberId),
          sql`exists (select 1 from ${organization} where ${organization.id} = ${otherMember.organizationId} and ${organization.staffTeam} = 1)`,
        ),
      )
      .where(and(eq(other.role, "elevated"), ne(other.userId, userId))),
  );

const LAST = "This is the only elevated admin. Make someone else one first.";

export async function setStaff(
  db: Database,
  me: Person,
  wayIn: string[],
  asked: { userId: string; role: StaffRole },
  now = Date.now(),
) {
  await mustBeElevated(db, me, wayIn);
  await keepFirstOnes(db, wayIn, now);
  const { userId, role } = asked;
  const changed = await db
    .update(staffMember)
    .set({ role })
    .where(
      and(
        eq(staffMember.userId, userId),
        inTeam(db),
        role === "elevated" ? undefined : notLast(db, userId),
      ),
    )
    .returning({ memberId: staffMember.memberId });
  if (changed.length) {
    await db
      .update(member)
      .set({ role: orgRole(role) })
      .where(eq(member.id, changed[0]!.memberId!));
    return;
  }
  const [there] = await staffRow(db, userId);
  throw there ? new PageError(409, LAST) : new PageError(404, "They aren't staff anymore.");
}

export async function addStaff(
  db: Database,
  me: Person,
  wayIn: string[],
  username: string,
  role: StaffRole,
  now = Date.now(),
): Promise<string> {
  await mustBeElevated(db, me, wayIn);
  const [person] = await db
    .select({ id: user.id, ageGroup: user.ageGroup, emailVerified: user.emailVerified })
    .from(user)
    .where(eq(user.username, tidyUsername(username)));
  if (!person) throw new PageError(404, "Nobody has that username.");
  if (person.ageGroup === "child" || person.ageGroup === "teen")
    throw new PageError(400, "Staff have to be 18 or older.");
  if (!person.emailVerified) throw new PageError(400, "They have to verify their email first.");
  await keepFirstOnes(db, wayIn, now);
  const [already] = await staffRow(db, person.id);
  if (!already) await join(db, person.id, role, me.id, now);
  return person.id;
}

export async function removeStaff(
  db: Database,
  me: Person,
  wayIn: string[],
  userId: string,
  now = Date.now(),
) {
  await mustBeElevated(db, me, wayIn);
  await keepFirstOnes(db, wayIn, now);
  // The role goes with the membership.
  await db.delete(member).where(and(eq(member.userId, userId), isTeam, notLast(db, userId)));
  const [there] = await staffRow(db, userId);
  if (there) throw new PageError(409, LAST);
}

/** The emails of everyone who may do this, for telling them about it. */
export const staffEmailsFor = async (
  db: Pick<Database, "select">,
  wayIn: string[],
  need: StaffNeed,
) => (await staffList(db, wayIn)).filter((person) => may(person, need)).map(({ email }) => email);

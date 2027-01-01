import { and, eq, inArray, sql } from "void/db";
import { staffMember, user } from "../../../db/schema.ts";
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
import type { Database } from "./notify.ts";

// Who is staff (`staff_member`). While nobody in it is elevated, everyone in `STAFF_EMAILS` whose
// email is verified is, so there's always a way in. `wayIn` is that list, in lowercase.

export interface Person {
  id: string;
  email: string;
  emailVerified: boolean;
}

const isElevated = eq(staffMember.role, "elevated");
const roleOf = (saved: string): StaffRole => readRole(saved) ?? "support";
const rank = (role: StaffRole) => STAFF_ROLES.findIndex(({ value }) => value === role);

/** Null for someone who isn't staff. */
export async function staffAccess(
  db: Pick<Database, "select">,
  person: Person | null | undefined,
  wayIn: string[],
): Promise<StaffAccess | null> {
  if (!person) return null;
  const [mine] = await db.select().from(staffMember).where(eq(staffMember.userId, person.id));
  if (mine?.role === "elevated") return { role: "elevated" };
  if (person.emailVerified && wayIn.includes(person.email.toLowerCase())) {
    const [anyone] = await db
      .select({ id: staffMember.userId })
      .from(staffMember)
      .where(isElevated)
      .limit(1);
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
  const [anyone] = await db
    .select({ id: staffMember.userId })
    .from(staffMember)
    .where(isElevated)
    .limit(1);
  if (anyone || !wayIn.length) return;
  const first = await firstOnes(db, wayIn);
  if (!first.length) return;
  await db
    .insert(staffMember)
    .values(first.map(({ userId }) => ({ userId, role: "elevated", createdAt: new Date(now) })))
    .onConflictDoUpdate({ target: staffMember.userId, set: { role: "elevated" } });
}

async function mustBeElevated(db: Database, me: Person, wayIn: string[]) {
  if (!may(await staffAccess(db, me, wayIn), "elevated"))
    throw new PageError(404, "There's nothing here.");
}

/** The change itself says no, so two at once can't take away the last ones. */
const notLast = (userId: string) =>
  sql`exists (select 1 from ${staffMember} where ${staffMember.role} = 'elevated' and ${staffMember.userId} <> ${userId})`;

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
    .where(and(eq(staffMember.userId, userId), role === "elevated" ? undefined : notLast(userId)))
    .returning({ id: staffMember.userId });
  if (changed.length) return;
  const [there] = await db
    .select({ id: staffMember.userId })
    .from(staffMember)
    .where(eq(staffMember.userId, userId));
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
  await db
    .insert(staffMember)
    .values({ userId: person.id, role, addedBy: me.id, createdAt: new Date(now) })
    .onConflictDoNothing();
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
  await db.delete(staffMember).where(and(eq(staffMember.userId, userId), notLast(userId)));
  const [there] = await db
    .select({ id: staffMember.userId })
    .from(staffMember)
    .where(eq(staffMember.userId, userId));
  if (there) throw new PageError(409, LAST);
}

/** The emails of everyone who may do this, for telling them about it. */
export const staffEmailsFor = async (
  db: Pick<Database, "select">,
  wayIn: string[],
  need: StaffNeed,
) => (await staffList(db, wayIn)).filter((person) => may(person, need)).map(({ email }) => email);

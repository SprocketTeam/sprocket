import { notFound } from "@tanstack/react-router";
import { db } from "void/db";
import { may, type StaffAccess, type StaffNeed } from "../staff/permissions.ts";
import { staffEmails } from "./gate.ts";
import { getRequest, keepPrivate } from "./page.ts";
import { sessionOf } from "./session.ts";
import { staffAccess, staffEmailsFor, type Person } from "./staffAccess.ts";

export const accessOf = (user: Person | null | undefined) => staffAccess(db, user, staffEmails());

export const mayDo = async (user: Person | null | undefined, need: StaffNeed) =>
  may(await accessOf(user), need);

/** Everyone who hears about it. */
export const staffFor = (need: StaffNeed) => staffEmailsFor(db, staffEmails(), need);

/** For the staff dashboard itself, which everyone on staff has. */
export async function anyStaff(): Promise<StaffAccess> {
  const access = await accessOf((await sessionOf(getRequest()))?.user);
  if (!access) throw notFound();
  keepPrivate();
  return access;
}

/**
 * Goes first in everything that staff load or do. Anyone who may do none of these gets the same page
 * as at an address that isn't there.
 */
export async function staffOnly(...needs: [StaffNeed, ...StaffNeed[]]) {
  const user = (await sessionOf(getRequest()))?.user;
  const access = await accessOf(user);
  if (!user || !needs.some((need) => may(access, need))) throw notFound();
  keepPrivate();
  return { user, access: access!, may: (need: StaffNeed) => may(access, need) };
}

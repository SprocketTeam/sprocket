import { eq, gt } from "void/db";
import { siteSwitch, waitlist } from "../../../db/schema.ts";
import type { Database } from "./notify.ts";
import { INVITE_DAYS } from "./signUpRoom.ts";

// Staff can stop new accounts at once from Reports (ADR 0083). Accounts that exist keep working.

const CLOSED = "sign-ups-closed";

export async function signUpsClosed(db: Database): Promise<boolean> {
  const rows = await db
    .select({ name: siteSwitch.name })
    .from(siteSwitch)
    .where(eq(siteSwitch.name, CLOSED));
  return rows.length > 0;
}

export async function closeSignUps(db: Database, now = Date.now()) {
  await db
    .insert(siteSwitch)
    .values({ name: CLOSED, since: new Date(now) })
    .onConflictDoNothing();
  // An invitation that still holds a place doesn't work now, so they hear again after it opens.
  await db
    .update(waitlist)
    .set({ invitedAt: null })
    .where(gt(waitlist.invitedAt, new Date(now - INVITE_DAYS * 24 * 60 * 60 * 1000)));
}

export async function openSignUps(db: Database) {
  await db.delete(siteSwitch).where(eq(siteSwitch.name, CLOSED));
}

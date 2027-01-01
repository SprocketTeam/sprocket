import { db } from "void/db";
import { canEmail, sendEmail } from "./email.ts";
import { deleteLeft, endDue, forgetLeft, mailManaged } from "./managedDaily.ts";
import { organizationsOpen } from "./organizations.ts";
import { siteOrigin } from "./settings.ts";
import { pauseShares, syncSomeShares } from "./sharePause.ts";
import { askStudio } from "./studio.ts";
import { deleteUnused, warnUnused } from "./unused.ts";

async function forget(userId: string) {
  const response = await askStudio(`account/${encodeURIComponent(userId)}`, {
    method: "DELETE",
    signal: AbortSignal.timeout(20_000),
  });
  // Not only the status: a method that a route doesn't have gets a page, with a 200.
  const body = response?.ok ? ((await response.json().catch(() => null)) as unknown) : null;
  return !!body && typeof body === "object" && "ok" in body;
}

const world = () => ({ db, send: sendEmail, origin: siteOrigin(), forget });

/** For the daily job. */
export const unusedAccounts = {
  warn: async () => (canEmail() ? warnUnused(world()) : 0),
  drop: () => deleteUnused(world()),
};

// While organizations are closed, nobody could turn their account into a personal one in time.
const ifOpen = (run: () => Promise<number>) => async () => (organizationsOpen(null) ? run() : 0);

/** The same, for accounts that an organization manages (ADR 0109). */
export const managedAccounts = {
  end: ifOpen(() => endDue({ db })),
  drop: ifOpen(() => deleteLeft(world())),
  mail: ifOpen(async () => (canEmail() ? mailManaged(world()) : 0)),
  shares: ifOpen(() => syncSomeShares(db, pauseShares, 200)),
  forget: ifOpen(() => forgetLeft({ db })),
};

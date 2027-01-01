import { defineScheduled } from "void";
import { db } from "void/db";
import { runSteps, siteCleanup } from "#lib/server/cleanup.ts";

// One time a day for everything: Cloudflare's free plan has few cron triggers (ADR 0084).
export const cron = "17 9 * * *";

// From `src/server.ts`: this file is built apart, where `void/env` and sign-up don't load.
async function inviteWaiting(): Promise<number> {
  const { sprocketInviteWaiting } = globalThis as {
    sprocketInviteWaiting?: () => Promise<number>;
  };
  if (!sprocketInviteWaiting) throw new Error("`src/server.ts` didn't set it.");
  return sprocketInviteWaiting();
}

async function endedShares(): Promise<number> {
  const { sprocketDropEndedShares } = globalThis as {
    sprocketDropEndedShares?: () => Promise<number>;
  };
  if (!sprocketDropEndedShares) throw new Error("`src/server.ts` didn't set it.");
  return sprocketDropEndedShares();
}

async function courseNotices(): Promise<number> {
  const { sprocketCourseNotices } = globalThis as {
    sprocketCourseNotices?: () => Promise<number>;
  };
  if (!sprocketCourseNotices) throw new Error("`src/server.ts` didn't set it.");
  return sprocketCourseNotices();
}

const unused = (what: "warn" | "drop") => async (): Promise<number> => {
  const { sprocketUnusedAccounts } = globalThis as {
    sprocketUnusedAccounts?: Record<typeof what, () => Promise<number>>;
  };
  if (!sprocketUnusedAccounts) throw new Error("`src/server.ts` didn't set it.");
  return sprocketUnusedAccounts[what]();
};

type Managed = "end" | "drop" | "mail" | "shares" | "forget";
const managed = (what: Managed) => async (): Promise<number> => {
  const { sprocketManagedAccounts } = globalThis as {
    sprocketManagedAccounts?: Record<Managed, () => Promise<number>>;
  };
  if (!sprocketManagedAccounts) throw new Error("`src/server.ts` didn't set it.");
  return sprocketManagedAccounts[what]();
};

export default defineScheduled(async () => {
  await runSteps({
    ...siteCleanup(db, Date.now()),
    unusedDeleted: unused("drop"),
    unusedWarned: unused("warn"),
    managedEnded: managed("end"),
    managedDeleted: managed("drop"),
    managedMailed: managed("mail"),
    managedShares: managed("shares"),
    managedForgotten: managed("forget"),
    invited: inviteWaiting,
    courseNotices,
    endedShares,
  });
});

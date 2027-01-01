import { and, eq, isNotNull, or, sql } from "void/db";
import { managedAccount, member } from "../../../db/schema.ts";
import type { OrgDatabase } from "./orgAccess.ts";
import { askStudio } from "./studio.ts";

// Links to what someone shared before an organization managed their account, which stop working
// until the account is theirs again (ADR 0109).

/** False when the studio didn't do it. */
export async function pauseShares(userId: string, pause: boolean): Promise<boolean> {
  const response = await askStudio(`pause/${encodeURIComponent(userId)}`, {
    method: pause ? "POST" : "DELETE",
  });
  // Not only the status: a method that a route doesn't have gets a page, with a 200.
  const answer = response?.ok ? ((await response.json().catch(() => null)) as unknown) : null;
  return !!answer && typeof answer === "object" && "ok" in answer;
}

/** A member's, and those of someone who left and whose account isn't personal yet. */
const hides = sql<number>`(exists (select 1 from ${member} where ${member.userId} = ${managedAccount.userId}
    and ${member.role} = 'member')
  or (${managedAccount.leftAt} is not null and ${managedAccount.personalAt} is null))`;

type Pause = typeof pauseShares;

async function settle(
  db: OrgDatabase,
  row: { userId: string; paused: boolean; hides: boolean },
  pause: Pause,
) {
  if (row.paused === row.hides) return false;
  if (!(await pause(row.userId, row.hides))) return false;
  await db
    .update(managedAccount)
    .set({ sharesPaused: row.hides })
    .where(eq(managedAccount.userId, row.userId));
  return true;
}

const columns = {
  userId: managedAccount.userId,
  paused: managedAccount.sharesPaused,
  hides: sql<number>`${hides}`.mapWith(Boolean),
};

export async function syncShares(db: OrgDatabase, userId: string, pause: Pause) {
  const [row] = await db
    .select(columns)
    .from(managedAccount)
    .where(eq(managedAccount.userId, userId));
  if (row && !(await settle(db, row, pause)) && row.paused !== row.hides)
    console.error("The studio didn't hear whose links work. The daily job tries again.");
}

/** For the daily job, when the studio didn't answer or many people left at once. */
export async function syncSomeShares(db: OrgDatabase, pause: Pause, most: number): Promise<number> {
  const rows = await db
    .select(columns)
    .from(managedAccount)
    // A child's account can't share, so it stays as it was.
    .where(
      and(
        or(
          and(eq(managedAccount.sharesPaused, true), sql`not ${hides}`),
          and(eq(managedAccount.sharesPaused, false), sql`${hides}`),
        ),
        isNotNull(managedAccount.userId),
      ),
    )
    .limit(most);
  let done = 0;
  for (const row of rows) if (await settle(db, row, pause)) done++;
  return done;
}

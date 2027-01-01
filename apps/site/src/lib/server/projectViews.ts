import { SHARE_ID } from "@sprocket/course";
import { and, desc, eq } from "void/db";
import { projectView, user } from "../../../db/schema.ts";
import { meets, takeTurn } from "./follows.ts";
import { shownProjects } from "./likes.ts";
import type { Database } from "./notify.ts";
import type { AskShared } from "./sharedProjects.ts";

// The shared projects someone opened, which only they see. These take what they need, so tests run them in Node.

export const HISTORY_PAGE = 48;
/** New projects: one that's there already only gets a new time. */
export const VIEWS_A_DAY = 500;

/** Accounts that can't like or follow have no Activity page, so nothing is kept that they couldn't see. */
async function keeps(db: Database, userId: string, now: number) {
  const rows = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.id, userId), eq(user.keepsViews, true), meets(db, now)));
  return rows.length > 0;
}

const mine = (userId: string, shareId: string) =>
  and(eq(projectView.userId, userId), eq(projectView.shareId, shareId));

export async function recordView(
  db: Database,
  ask: AskShared,
  userId: string,
  shareId: string,
  now = Date.now(),
) {
  if (!SHARE_ID.test(shareId) || !(await keeps(db, userId, now))) return;
  const viewedAt = new Date(now);
  const again = await db
    .update(projectView)
    .set({ viewedAt })
    .where(mine(userId, shareId))
    .returning({ id: projectView.shareId });
  if (again.length || !(await takeTurn(db, userId, "view", VIEWS_A_DAY, now))) return;
  if (!(await ask([shareId]))?.some((project) => project.id === shareId)) return;
  await db
    .insert(projectView)
    .values({ userId, shareId, viewedAt })
    .onConflictDoUpdate({
      target: [projectView.userId, projectView.shareId],
      set: { viewedAt },
    });
}

export async function keepsViews(db: Pick<Database, "select">, userId: string) {
  const [row] = await db.select({ keeps: user.keepsViews }).from(user).where(eq(user.id, userId));
  return !!row?.keeps;
}

/** What's there stays until they clear it. */
export async function setKeepsViews(db: Database, userId: string, keepsViews: boolean) {
  await db.update(user).set({ keepsViews }).where(eq(user.id, userId));
}

/** One page, newest first, without what isn't shared now. `projects` is null when the studio doesn't answer. */
export async function viewedProjects(db: Database, ask: AskShared, userId: string, page = 1) {
  const rows = await db
    .select({ id: projectView.shareId })
    .from(projectView)
    .where(eq(projectView.userId, userId))
    .orderBy(desc(projectView.viewedAt), projectView.shareId)
    .limit(HISTORY_PAGE + 1)
    .offset((page - 1) * HISTORY_PAGE);
  const ids = rows.slice(0, HISTORY_PAGE).map(({ id }) => id);
  return {
    any: page > 1 || ids.length > 0,
    more: rows.length > HISTORY_PAGE,
    projects: await shownProjects(db, ask, ids),
  };
}

export async function forgetView(db: Database, userId: string, shareId: string) {
  await db.delete(projectView).where(mine(userId, shareId));
}

export async function forgetViews(db: Database, userId: string) {
  await db.delete(projectView).where(eq(projectView.userId, userId));
}

/** For Download My Data. */
export async function viewData(db: Database, userId: string) {
  const rows = await db
    .select({ id: projectView.shareId, viewedAt: projectView.viewedAt })
    .from(projectView)
    .where(eq(projectView.userId, userId))
    .orderBy(desc(projectView.viewedAt));
  return {
    keepsHistory: await keepsViews(db, userId),
    history: rows.map(({ id, viewedAt }) => ({ id, openedAt: viewedAt.toISOString() })),
  };
}

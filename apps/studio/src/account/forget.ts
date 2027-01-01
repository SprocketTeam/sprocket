import { db, eq } from "void/db";
import {
  cloudProject,
  cloudSplit,
  cloudTrash,
  cloudValue,
  lessonProgress,
  lessonProject,
  shareReport,
  sharingPause,
} from "../../db/schema.ts";
import { deleteFilesOf, deleteOldFiles } from "../cloud/files.ts";
import { deleteShares } from "../cloud/shares.ts";
import { ownedTeamIds } from "../cloud/spaces.ts";
import { endTeams, forgetInTeams } from "../cloud/teams.ts";
import { forgetGitHub } from "../github/serve.ts";
import { deleteSyncedSettings } from "./settingsStore.ts";

/**
 * Deletes what the studio keeps for an account, at once: nothing waits in the trash, and the teams it
 * owns go with it. `sharing_ban` stays: the site deletes the account
 * after this, and that can still fail.
 */
export async function forgetAccount(userId: string) {
  const teams = await ownedTeamIds(userId);
  // The files first: if this stops halfway, the rows still say what's left.
  for (const space of [userId, ...teams]) await deleteFilesOf(space);
  await endTeams(teams);
  await deleteShares(userId);
  await forgetGitHub(userId);
  await deleteSyncedSettings(userId);
  await db.update(shareReport).set({ reporterId: null }).where(eq(shareReport.reporterId, userId));
  await db.delete(cloudProject).where(eq(cloudProject.userId, userId));
  await db.delete(cloudTrash).where(eq(cloudTrash.userId, userId));
  await deleteOldFiles(userId);
  await forgetInTeams(userId);
  await db.delete(sharingPause).where(eq(sharingPause.userId, userId));
  await db.delete(cloudSplit).where(eq(cloudSplit.userId, userId));
  await db.delete(cloudValue).where(eq(cloudValue.userId, userId));
  await db.delete(lessonProject).where(eq(lessonProject.userId, userId));
  await db.delete(lessonProgress).where(eq(lessonProgress.userId, userId));
}

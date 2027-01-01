import { and, db, eq } from "void/db";
import { storage } from "void/storage";
import { shareReport } from "../../db/schema.ts";
import { spend } from "./budget.ts";
import { keyFor, type Share } from "./shareStore.ts";

// Server only: staff look at the version that someone reported, not at what its maker changed it to
// (ADR 0102). The version before the shared one is always kept, because a visitor can still have it
// open. A reported one is copied, and stays until staff are done with it.

/** Copies for one project, so that many reports can't fill the storage. */
const MOST_KEPT = 5;

type Kept = Pick<Share, "id" | "userId">;
const previousKey = ({ userId, id }: Kept) => `shares/${userId}/${id}.previous.sprocket`;
export const reportedKey = (shareId: string, version: number) =>
  `reports/${shareId}/${version}.sprocket`;

async function copy(from: string, to: string): Promise<boolean> {
  if (!(await spend("read")) || !(await spend("write"))) return false;
  const object = await storage.get(from);
  if (!object) return false;
  await storage.put(to, await new Response(object.body).arrayBuffer(), {
    httpMetadata: { contentType: "application/octet-stream" },
  });
  return true;
}

/** Before an update replaces the shared file. */
export const keepPrevious = (share: Kept) =>
  copy(keyFor(share.userId, share.id), previousKey(share));

const keptOf = (shareId: string) =>
  db
    .selectDistinct({ version: shareReport.version })
    .from(shareReport)
    .where(and(eq(shareReport.shareId, shareId), eq(shareReport.kept, true)));

/** Copies the version that a report is about. False when it isn't there anymore, and staff see that. */
export async function keepReported(share: Share, version: number): Promise<boolean> {
  const kept = await keptOf(share.id);
  if (kept.some((k) => k.version === version)) return true;
  if (kept.length >= MOST_KEPT) return false;
  const from =
    version === share.version
      ? keyFor(share.userId, share.id)
      : version === share.version - 1
        ? previousKey(share)
        : undefined;
  return !!from && copy(from, reportedKey(share.id, version));
}

/** Once staff left a project up. */
export async function dropReported(shareId: string) {
  const kept = await keptOf(shareId);
  for (const { version } of kept) await storage.delete(reportedKey(shareId, version));
  if (kept.length)
    await db.update(shareReport).set({ kept: false }).where(eq(shareReport.shareId, shareId));
}

/** With the share itself. */
export async function dropVersions(share: Kept) {
  await storage.delete(previousKey(share));
  await dropReported(share.id);
}

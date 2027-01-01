import { env } from "cloudflare:workers";
import { db, sql } from "void/db";
import {
  cloudProject,
  cloudTrash,
  rateLimit,
  sharedProject,
  syncedSettings,
} from "../../db/schema.ts";
import type { Except } from "./room.ts";

// Server only. R2 has no spending cap, so Sprocket Cloud stops short of the free tier
// (10 GB, 1 million writes, and 10 million reads a month) instead of paying past it.

export const BUDGET = { bytes: 8 * 1024 ** 3, writes: 800_000, reads: 8_000_000 };

export const CLOUD_OFF = "Sprocket Cloud isn't available right now. Try again later.";
export const CLOUD_FULL = "Sprocket Cloud is full right now. Try again later.";

/** Adds one to `key`'s count in `window`, starting over when the window changes. */
export async function bump(key: string, window: number): Promise<number> {
  const [row] = await db
    .insert(rateLimit)
    .values({ key, window, count: 1 })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`case when ${rateLimit.window} = ${window} then ${rateLimit.count} + 1 else 1 end`,
        window,
      },
    })
    .returning({ count: rateLimit.count });
  return row?.count ?? 0;
}

export function cloudOff(): boolean {
  const off = env.CLOUD_STORAGE_OFF;
  return off === true || off === "true" || off === "1";
}

const thisMonth = () => {
  const now = new Date();
  return now.getUTCFullYear() * 12 + now.getUTCMonth();
};

/** Counts one R2 read or write; false when Sprocket Cloud is off or this month's share is spent. */
export async function spend(op: "read" | "write"): Promise<boolean> {
  if (cloudOff()) return false;
  const count = await bump(`r2:${op}`, thisMonth());
  return count <= (op === "read" ? BUDGET.reads : BUDGET.writes);
}

/** Whether everything kept together still fits with `size` more. An updated share counts twice, with the version before it. */
export async function fitsBudget(
  {
    project,
    share,
    settings,
  }: {
    project?: Except["project"];
    share?: { userId: string; id: string };
    /** Whose settings file is replaced. */
    settings?: string;
  },
  size: number,
): Promise<boolean> {
  const [kept] = await db.all<{ bytes: number }>(sql`select
    (select coalesce(sum(${cloudProject.size}), 0) from ${cloudProject}
      where not (${cloudProject.userId} = ${project?.space ?? ""} and ${cloudProject.projectId} = ${project?.id ?? ""}))
    + (select coalesce(sum(${cloudTrash.size}), 0) from ${cloudTrash})
    + (select coalesce(sum(case when ${sharedProject.version} > 1 then ${sharedProject.size} * 2 else ${sharedProject.size} end), 0) from ${sharedProject}
      where not (${sharedProject.userId} = ${share?.userId ?? ""} and ${sharedProject.projectId} = ${share?.id ?? ""}))
    + (select coalesce(sum(${syncedSettings.size}), 0) from ${syncedSettings}
      where ${syncedSettings.userId} <> ${settings ?? ""}) as bytes`);
  return Number(kept?.bytes ?? 0) + size <= BUDGET.bytes;
}

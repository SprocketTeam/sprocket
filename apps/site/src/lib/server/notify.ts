import { and, eq, or, type db } from "void/db";
import { block, notification } from "../../../db/schema.ts";
import type { NotificationKind } from "../people/notifications.ts";

export type Database = Pick<typeof db, "delete" | "insert" | "select" | "update">;

/** Whether either person blocked the other (ADR 0088). */
export async function blockedBetween(db: Database, a: string, b: string): Promise<boolean> {
  const rows = await db
    .select({ by: block.userId })
    .from(block)
    .where(
      or(
        and(eq(block.userId, a), eq(block.blockedId, b)),
        and(eq(block.userId, b), eq(block.blockedId, a)),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export interface Notice {
  kind: NotificationKind;
  /** Who gets it. */
  userId: string;
  /** Who did it. */
  actorId: string;
  shareId?: string;
  commentId?: string;
  now?: number;
}

/** Tells someone what another person did. The same thing done again tells them nothing new. */
export async function notify(db: Database, { now = Date.now(), ...notice }: Notice) {
  if (notice.userId === notice.actorId) return;
  if (await blockedBetween(db, notice.userId, notice.actorId)) return;
  await db
    .insert(notification)
    .values({ id: crypto.randomUUID(), createdAt: new Date(now), ...notice })
    .onConflictDoNothing();
}

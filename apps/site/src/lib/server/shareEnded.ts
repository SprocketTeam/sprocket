import { SHARE_ID } from "@sprocket/course";
import { and, eq, gt, inArray, or, type db } from "void/db";
import type { SQLiteColumn, SQLiteTable } from "void/schema-d1";
import {
  comment,
  commentReport,
  notification,
  pick,
  profilePin,
  projectLike,
  projectView,
  textReview,
} from "../../../db/schema.ts";

// What the site keeps about a shared project goes when the share ends (ADR 0090).

type Database = Pick<typeof db, "delete" | "select">;

/** D1 takes 100 values at a time. */
export const MOST_SHARES = 50;

/** Texts whose target is the share itself. */
const OF_SHARES = ["project", "tagline"];

/** The ids someone sent, or null when that isn't a list of them. */
export function readShareIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.length || value.length > MOST_SHARES) return null;
  return value.every((id): id is string => typeof id === "string" && SHARE_ID.test(id))
    ? value
    : null;
}

/** Safe to repeat. */
export async function dropShares(db: Database, ids: string[]) {
  const comments = db.select({ id: comment.id }).from(comment).where(inArray(comment.shareId, ids));
  await db
    .delete(textReview)
    .where(
      or(
        and(eq(textReview.kind, "comment"), inArray(textReview.targetId, comments)),
        and(inArray(textReview.kind, OF_SHARES), inArray(textReview.targetId, ids)),
      ),
    );
  await db.delete(commentReport).where(inArray(commentReport.commentId, comments));
  await db.delete(comment).where(inArray(comment.shareId, ids));
  await db.delete(projectLike).where(inArray(projectLike.shareId, ids));
  await db.delete(projectView).where(inArray(projectView.shareId, ids));
  await db.delete(profilePin).where(inArray(profilePin.shareId, ids));
  await db.delete(pick).where(inArray(pick.shareId, ids));
  await db.delete(notification).where(inArray(notification.shareId, ids));
}

/** The next shares that anything here is about, in the order of their ids. */
async function sharesAfter(db: Database, after: string): Promise<string[]> {
  const from = (table: SQLiteTable, id: SQLiteColumn, only?: ReturnType<typeof eq>) =>
    db
      .select({ id })
      .from(table)
      .where(and(gt(id, after), only))
      .groupBy(id)
      .orderBy(id)
      .limit(MOST_SHARES) as unknown as Promise<{ id: string }[]>;
  const found = await Promise.all([
    from(comment, comment.shareId),
    from(projectLike, projectLike.shareId),
    from(projectView, projectView.shareId),
    from(profilePin, profilePin.shareId),
    from(pick, pick.shareId),
    from(notification, notification.shareId),
    from(textReview, textReview.targetId, inArray(textReview.kind, OF_SHARES)),
  ]);
  const ids = new Set(found.flat().map(({ id }) => id));
  return [...ids].sort().slice(0, MOST_SHARES);
}

const ROUNDS = 5;
const LETTERS = "23456789abcdefghijkmnpqrstuvwxyz";

/**
 * Finds what stayed because the site didn't answer when a share ended. `ended` says which of some ids
 * the studio doesn't have anymore, or null when it doesn't answer. It starts at a random id, so each
 * share gets its turn when there are more than one run can ask about.
 */
export async function dropLeftovers(
  db: Database,
  ended: (ids: string[]) => Promise<string[] | null>,
  start = LETTERS[Math.floor(Math.random() * LETTERS.length)]!,
): Promise<number> {
  let after = start;
  let wrapped = false;
  let dropped = 0;
  for (let round = 0; round < ROUNDS; round++) {
    const ids = await sharesAfter(db, after);
    if (ids.length) {
      const answer = await ended(ids);
      if (!answer) throw new Error("The studio didn't say which shares ended.");
      const gone = ids.filter((id) => answer.includes(id));
      if (gone.length) await dropShares(db, gone);
      dropped += gone.length;
      after = ids.at(-1)!;
    }
    if (ids.length < MOST_SHARES) {
      if (wrapped) break;
      wrapped = true;
      after = "";
    }
  }
  return dropped;
}

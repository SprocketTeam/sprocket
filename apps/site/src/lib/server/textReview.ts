import { and, asc, eq, exists, inArray, ne, sql } from "void/db";
import { comment, textReview, user } from "../../../db/schema.ts";
import { checkText, type Checker, type Database } from "./textCheck.ts";

// Text that waits for staff (ADR 0086). Pages that other people see never read this table.

/** Bios, names and taglines of the studio's shared projects, and comments on them. */
export type TextKind = "bio" | "project" | "tagline" | "comment";

export interface PublicText {
  kind: TextKind;
  userId: string;
  targetId: string;
  text: string;
}

/** A bio's row stays without its text, so its writer sees that it wasn't allowed. */
const REFUSED = "refused";

const at = (kind: TextKind, targetId: string) =>
  and(eq(textReview.kind, kind), eq(textReview.targetId, targetId));

export async function dropReview(db: Database, kind: TextKind, targetId: string) {
  await db.delete(textReview).where(at(kind, targetId));
}

/** Takes one text off the list. False when a newer one replaced it. */
async function finish(db: Database, id: string) {
  const rows = await db
    .delete(textReview)
    .where(eq(textReview.id, id))
    .returning({ id: textReview.id });
  return rows.length > 0;
}

/**
 * Checks a text that already passed the word filter. Every text gets a new id, and `publish` works
 * only while that id is listed, so a late answer about an old text does nothing.
 */
export async function reviewText(
  { kind, userId, targetId, text }: PublicText,
  checker: Checker,
  publish: (db: Database, id: string) => Promise<boolean> = finish,
): Promise<"approved" | "waiting"> {
  const { db } = checker;
  const [listed] = await db.select().from(textReview).where(at(kind, targetId));
  if (listed?.text === text && listed.reason !== REFUSED) return "waiting";
  const id = crypto.randomUUID();
  // Listed before the check, so staff still see it if the server stops halfway.
  const row = { id, userId, text, reason: "unanswered", createdAt: new Date() };
  await db
    .insert(textReview)
    .values({ ...row, kind, targetId })
    .onConflictDoUpdate({ target: [textReview.kind, textReview.targetId], set: row });
  const answer = await checkText(text, userId, checker);
  if (answer.safe) return (await publish(db, id)) ? "approved" : "waiting";
  await db.update(textReview).set({ reason: answer.reason }).where(eq(textReview.id, id));
  return "waiting";
}

const profileJson = sql`case when json_valid(${user.profile}) then ${user.profile} else '{}' end`;

/** Everything on a profile but the bio, which a check may be changing at the same time. */
export async function saveLook(
  db: Database,
  userId: string,
  {
    color,
    shown,
    projects,
    named,
  }: { color: string; shown: boolean | null; projects: boolean; named: boolean },
) {
  await db
    .update(user)
    .set({
      profile: sql`json_set(${profileJson}, '$.color', ${color}, '$.shown', json(${JSON.stringify(shown)}), '$.projects', json(${JSON.stringify(projects)}), '$.named', json(${JSON.stringify(named)}))`,
    })
    .where(eq(user.id, userId));
}

async function publishBio(db: Database, id: string) {
  const listed = db.select({ text: textReview.text }).from(textReview).where(eq(textReview.id, id));
  const rows = await db
    .update(user)
    .set({ profile: sql`json_set(${profileJson}, '$.bio', (${listed}))` })
    .where(
      and(
        exists(listed),
        eq(
          user.id,
          sql`(select ${textReview.userId} from ${textReview} where ${textReview.id} = ${id})`,
        ),
      ),
    )
    .returning({ id: user.id });
  await finish(db, id);
  return rows.length > 0;
}

const reviewedComment = (db: Database, id: string) =>
  and(
    eq(comment.state, "waiting"),
    inArray(
      comment.id,
      db
        .select({ id: textReview.targetId })
        .from(textReview)
        .where(and(eq(textReview.id, id), eq(textReview.kind, "comment"))),
    ),
  );

export async function publishComment(db: Database, id: string) {
  const rows = await db
    .update(comment)
    .set({ state: "shown" })
    .where(reviewedComment(db, id))
    .returning({ id: comment.id });
  await finish(db, id);
  return rows.length > 0;
}

/** Its writer sees that it wasn't allowed, without the text. */
async function refuseComment(db: Database, id: string) {
  const rows = await db
    .update(comment)
    .set({ state: "refused", text: "" })
    .where(reviewedComment(db, id))
    .returning({ id: comment.id });
  await finish(db, id);
  return rows.length > 0;
}

/** Saves a bio, which waits when the check doesn't allow it. `approved` is the one people see now. */
export async function saveBio(userId: string, bio: string, approved: string, checker: Checker) {
  if (bio && bio !== approved)
    return reviewText({ kind: "bio", userId, targetId: userId, text: bio }, checker, publishBio);
  // First, so a check that is still running has nothing left to publish.
  await dropReview(checker.db, "bio", userId);
  await checker.db
    .update(user)
    .set({ profile: sql`json_set(${profileJson}, '$.bio', ${bio})` })
    .where(eq(user.id, userId));
  return "approved";
}

export interface BioReview {
  text: string;
  refused: boolean;
}

/** Only for the person who wrote it. */
export async function bioReviewOf(db: Database, userId: string): Promise<BioReview | null> {
  const [row] = await db.select().from(textReview).where(at("bio", userId));
  return row ? { text: row.text, refused: row.reason === REFUSED } : null;
}

export const waitingTexts = (db: Database) =>
  db
    .select({
      id: textReview.id,
      kind: textReview.kind,
      targetId: textReview.targetId,
      text: textReview.text,
      reason: textReview.reason,
      createdAt: textReview.createdAt,
      username: user.username,
      /** The project a comment is on. */
      shareId: comment.shareId,
    })
    .from(textReview)
    .innerJoin(user, eq(user.id, textReview.userId))
    .leftJoin(comment, and(eq(textReview.kind, "comment"), eq(comment.id, textReview.targetId)))
    .where(ne(textReview.reason, REFUSED))
    .orderBy(asc(textReview.createdAt))
    .limit(100);

/** Gives the studio staff's answer. "changed" when the project has another name now or isn't shared. */
export type TellStudio = (answer: {
  kind: "project" | "tagline";
  id: string;
  text: string;
  approved: boolean;
}) => Promise<"done" | "changed" | "failed">;

const CHANGED = "That text changed or was already reviewed.";

/** Staff's answer. Returns the problem, if there is one. */
export async function decide(
  db: Database,
  id: string,
  approved: boolean,
  tellStudio: TellStudio,
  /** Runs after a comment shows. */
  commentApproved: (commentId: string) => Promise<void>,
): Promise<string | undefined> {
  const [row] = await db
    .select()
    .from(textReview)
    .where(and(eq(textReview.id, id), ne(textReview.reason, REFUSED)));
  if (!row) return CHANGED;
  if (row.kind === "bio") {
    if (approved) return (await publishBio(db, id)) ? undefined : CHANGED;
    const rows = await db
      .update(textReview)
      .set({ text: "", reason: REFUSED })
      .where(eq(textReview.id, id))
      .returning({ id: textReview.id });
    return rows.length ? undefined : CHANGED;
  }
  if (row.kind === "comment") {
    if (!approved) return (await refuseComment(db, id)) ? undefined : CHANGED;
    if (!(await publishComment(db, id))) return CHANGED;
    await commentApproved(row.targetId);
    return undefined;
  }
  const told = await tellStudio({
    kind: row.kind === "tagline" ? "tagline" : "project",
    id: row.targetId,
    text: row.text,
    approved,
  });
  // Stays listed, so staff can try again.
  if (told === "failed") return "Couldn't reach Sprocket Studio.";
  await finish(db, id);
  return told === "changed" ? CHANGED : undefined;
}

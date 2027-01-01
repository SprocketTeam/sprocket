import { DOMAIN, type ReportReason, type ShareForSite } from "@sprocket/course";
import { cleanLine, publicTextProblem } from "@sprocket/safety/text";
import {
  and,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  not,
  notExists,
  or,
  sql,
} from "void/db";
import {
  aiDay,
  ban,
  block,
  comment,
  commentReport,
  member,
  notification,
  organization,
  user,
} from "../../../db/schema.ts";
import {
  COMMENT_LIMITS,
  isCommentReason,
  type CommentList,
  type CommentState,
  type CommentView,
} from "../comments/comments.ts";
import { readBadge } from "@sprocket/ui/lib/badges";
import { isShown, readProfile } from "../profile/profile.ts";
import { blockedBetween, notify, type Database } from "./notify.ts";
import type { Standing } from "./standing.ts";
import type { Checker } from "./textCheck.ts";
import { dropReview, publishComment, reviewText } from "./textReview.ts";
import type { CommentAlert } from "./staffAlert.ts";

// Comments on shared projects (ADR 0090). `live.ts` in lib/comments connects these to the real site.

export interface Site {
  db: Database;
  standing: (userId: string) => Promise<Standing>;
  /** Null when visitors can't open it. Throws when the studio doesn't answer. */
  share: (id: string) => Promise<ShareForSite | null>;
  tellStaff?: (alert: CommentAlert) => Promise<unknown>;
  now?: number;
}

export interface Person {
  id: string;
  staff: boolean;
}

export const GONE = "That comment isn't there anymore.";
const OFF = "Comments are off.";
const WEEK = 7 * 24 * 60 * 60 * 1000;

type Row = typeof comment.$inferSelect;

/** What `standingOf` says about comments, for many people in one query. */
function mayComment(db: Database, now: number) {
  return and(
    eq(user.ageGroup, "adult"),
    notExists(
      db
        .select({ id: member.id })
        .from(member)
        .innerJoin(organization, eq(member.organizationId, organization.id))
        .where(
          and(
            eq(member.userId, user.id),
            eq(member.role, "member"),
            eq(organization.status, "approved"),
          ),
        ),
    ),
    notExists(
      db
        .select({ id: ban.id })
        .from(ban)
        .where(
          and(
            eq(ban.userId, user.id),
            eq(ban.kind, "account"),
            isNull(ban.liftedAt),
            or(isNull(ban.until), gt(ban.until, new Date(now))),
          ),
        ),
    ),
  );
}

/** Comments by other people that this person may see. The query has to join the writer. */
const visibleTo = (db: Database, userId: string, now: number) =>
  and(
    eq(comment.state, "shown"),
    mayComment(db, now),
    notExists(
      db
        .select({ by: block.userId })
        .from(block)
        .where(
          or(
            and(eq(block.userId, userId), eq(block.blockedId, comment.userId)),
            and(eq(block.userId, comment.userId), eq(block.blockedId, userId)),
          ),
        ),
    ),
  );

/** The project, if this person may read and write comments on it. `off` never says which reason it is. */
async function placeFor(site: Site, userId: string, shareId: string) {
  if (!(await site.standing(userId)).comments) return "none";
  const share = await site.share(shareId);
  if (!share?.comments) return "off";
  if (share.userId === userId) return share;
  const [owner, blocked] = await Promise.all([
    site.standing(share.userId),
    blockedBetween(site.db, userId, share.userId),
  ]);
  return owner.comments && !blocked ? share : "off";
}

/** Counts one more in a day unless that would pass the limit. The daily job deletes old days. */
export async function countToday(db: Database, key: string, limit: number, now: number) {
  const rows = await db
    .insert(aiDay)
    .values({ day: `${new Date(now).toISOString().slice(0, 10)}:${key}`, used: 1 })
    .onConflictDoUpdate({
      target: aiDay.day,
      set: { used: sql`${aiDay.used} + 1` },
      setWhere: lt(aiDay.used, limit),
    })
    .returning({ used: aiDay.used });
  return rows.length > 0;
}

function parsed(json: string | null): unknown {
  try {
    return json ? JSON.parse(json) : null;
  } catch {
    return null;
  }
}

const isOpen = (db: Database, open = true) =>
  db
    .select({ id: commentReport.commentId })
    .from(commentReport)
    .where(
      and(
        eq(commentReport.commentId, comment.id),
        open ? isNull(commentReport.resolvedAt) : isNotNull(commentReport.resolvedAt),
      ),
    );

const cursorOf = ({ createdAt, id }: Pick<Row, "createdAt" | "id">) =>
  `${createdAt.getTime()}.${id}`;

function before(cursor: string | null) {
  const [, at, id] = /^(\d{1,15})\.(.+)$/.exec(cursor ?? "") ?? [];
  if (!at || !id) return undefined;
  const date = new Date(Number(at));
  return or(lt(comment.createdAt, date), and(eq(comment.createdAt, date), lt(comment.id, id)));
}

export async function listComments(
  site: Site,
  person: Person | null,
  shareId: string,
  cursor: string | null = null,
): Promise<CommentList> {
  if (!person) return { state: "signedOut" };
  const place = await placeFor(site, person.id, shareId);
  if (typeof place === "string") return { state: place };
  const { db, now = Date.now() } = site;
  const rows = await db
    .select({
      id: comment.id,
      userId: comment.userId,
      text: comment.text,
      state: comment.state,
      createdAt: comment.createdAt,
      username: user.username,
      profile: user.profile,
      badge: user.badge,
      reported: sql<number>`exists(select 1 from ${commentReport} where ${commentReport.commentId} = ${comment.id} and ${commentReport.userId} = ${person.id})`,
    })
    .from(comment)
    .innerJoin(user, eq(user.id, comment.userId))
    .where(
      and(
        eq(comment.shareId, shareId),
        before(cursor),
        or(
          and(eq(comment.userId, person.id), ne(comment.state, "deleted")),
          visibleTo(db, person.id, now),
        ),
      ),
    )
    .orderBy(desc(comment.createdAt), desc(comment.id))
    .limit(COMMENT_LIMITS.page + 1);
  const shown = rows.slice(0, COMMENT_LIMITS.page);
  const last = shown.at(-1);
  return {
    state: "on",
    comments: shown.map(({ userId, createdAt, profile, badge, ...row }) => {
      const mine = userId === person.id;
      return {
        ...row,
        username: row.username ?? "",
        state: row.state as CommentState,
        profile: isShown(readProfile(parsed(profile)), false),
        badge: readBadge(badge),
        at: createdAt.getTime(),
        mine,
        canDelete: mine || place.userId === person.id || person.staff,
        reported: !!row.reported,
      };
    }),
    next: rows.length > shown.length && last ? cursorOf(last) : null,
  };
}

const tellOwner = (
  db: Database,
  share: ShareForSite,
  row: Pick<Row, "id" | "shareId" | "userId">,
) =>
  notify(db, {
    kind: "comment",
    userId: share.userId,
    actorId: row.userId,
    shareId: row.shareId,
    commentId: row.id,
  }).catch((error: unknown) => console.error("Couldn't tell someone about a comment.", error));

/** After staff approve one. The owner hears about it only if it shows now. */
export async function commentApproved(site: Site, id: string) {
  const [row] = await site.db.select().from(comment).where(eq(comment.id, id));
  if (row?.state !== "shown") return;
  const place = await placeFor(site, row.userId, row.shareId);
  if (typeof place !== "string") await tellOwner(site.db, place, row);
}

export type Posted = { comment: CommentView } | { problem: string };

export async function postComment(
  site: Site,
  checker: Checker,
  person: Person & { username: string },
  shareId: string,
  written: string,
): Promise<Posted> {
  const { db, now = Date.now() } = site;
  const place = await placeFor(site, person.id, shareId);
  if (typeof place === "string") return { problem: OFF };
  const text = cleanLine(written);
  if (!text) return { problem: "Write a comment first." };
  if (text.length > COMMENT_LIMITS.letters)
    return { problem: `A comment can have up to ${COMMENT_LIMITS.letters} characters.` };
  const problem = publicTextProblem(text, "Your comment", DOMAIN);
  if (problem) return { problem };
  const waiting = await db
    .select({ id: comment.id })
    .from(comment)
    .where(and(eq(comment.userId, person.id), eq(comment.state, "waiting")))
    .limit(COMMENT_LIMITS.waiting);
  if (waiting.length >= COMMENT_LIMITS.waiting)
    return {
      problem: `You have ${COMMENT_LIMITS.waiting} comments waiting for review. Try again after that.`,
    };
  if (!(await countToday(db, `comment:${person.id}`, COMMENT_LIMITS.perDay, now)))
    return { problem: "You've written a lot of comments today. Try again tomorrow." };

  const row = {
    id: crypto.randomUUID(),
    shareId,
    userId: person.id,
    text,
    state: "waiting" satisfies CommentState,
    createdAt: new Date(now),
  };
  await db.insert(comment).values(row);
  let answer;
  try {
    answer = await reviewText(
      { kind: "comment", userId: person.id, targetId: row.id, text },
      checker,
      publishComment,
    );
  } catch (error) {
    // Without its place on the list, nobody would ever look at it.
    await wipe(db, row.id);
    throw error;
  }
  if (answer === "approved") await tellOwner(db, place, row);
  const [writer] = await db.select({ badge: user.badge }).from(user).where(eq(user.id, person.id));
  return {
    comment: {
      id: row.id,
      username: person.username,
      profile: false,
      badge: readBadge(writer?.badge),
      text,
      at: now,
      mine: true,
      state: answer === "approved" ? "shown" : "waiting",
      canDelete: true,
      reported: false,
    },
  };
}

/** Deletes it with everything about it. Not left to the cascade: it only runs where foreign keys are on. */
async function wipe(db: Database, id: string) {
  await dropReview(db, "comment", id);
  await db.delete(notification).where(eq(notification.commentId, id));
  await db.delete(commentReport).where(eq(commentReport.commentId, id));
  await db.delete(comment).where(eq(comment.id, id));
}

/** The writer, the project's owner, and staff. Anyone else gets the answer for one that isn't there. */
export async function deleteComment(site: Site, person: Person, id: string) {
  const { db } = site;
  const [row] = await db.select().from(comment).where(eq(comment.id, id));
  if (!row || row.state === "deleted") return GONE;
  if (row.userId !== person.id) {
    if (row.state !== "shown" && row.state !== "hidden") return GONE;
    const owns = (await site.share(row.shareId))?.userId === person.id;
    if (!owns) return person.staff ? removeComment(db, id) : GONE;
  }
  // One with reports stays for staff, or deleting it would save its writer from a ban.
  const kept = await db
    .update(comment)
    .set({ state: "deleted" })
    .where(and(eq(comment.id, id), exists(isOpen(db))))
    .returning({ id: comment.id });
  if (!kept.length) return wipe(db, id);
  await db.delete(notification).where(eq(notification.commentId, id));
}

const POINTS: Record<ReportReason, number> = {
  personal: 4,
  danger: 4,
  adult: 4,
  scam: 3,
  bullying: 2,
  language: 2,
  username: 1,
  other: 1,
  copied: 0,
};
/** Three people for the most severe reasons, so two never do it. */
const HIDES_AT = 12;

/** Whether reports of a comment hide it until staff look. One from each person. */
export const reportsHide = (reasons: string[]) =>
  reasons.reduce((sum, reason) => sum + (POINTS[reason as ReportReason] ?? 0), 0) >= HIDES_AT;

/** True when these reports just hid it. */
async function hideIfNeeded(db: Database, id: string, now: number) {
  const counted = await db
    .select({ reason: commentReport.reason })
    .from(commentReport)
    .innerJoin(user, eq(user.id, commentReport.userId))
    .where(
      and(
        eq(commentReport.commentId, id),
        isNull(commentReport.resolvedAt),
        // New accounts are cheap to make, so theirs only reach staff.
        eq(user.emailVerified, true),
        sql`${user.createdAt} <= ${commentReport.createdAt} - ${WEEK}`,
        mayComment(db, now),
      ),
    );
  if (!reportsHide(counted.map(({ reason }) => reason))) return false;
  const rows = await db
    .update(comment)
    .set({ state: "hidden" })
    // Staff who kept it already looked at these same words.
    .where(and(eq(comment.id, id), eq(comment.state, "shown"), notExists(isOpen(db, false))))
    .returning({ id: comment.id });
  return rows.length > 0;
}

const SEVERE = 4;
/** So that many small reports can't use up the day's emails before a severe one comes. */
export const SMALL_ALERTS_PER_DAY = 10;

/** Whether staff hear about the newest of these open reports: the first one, and the first severe one. */
export function alertLevel(open: string[], reason: ReportReason): "severe" | "new" | null {
  const severe = open.filter((id) => (POINTS[id as ReportReason] ?? 0) >= SEVERE).length;
  if (POINTS[reason] >= SEVERE && severe === 1) return "severe";
  return open.length === 1 ? "new" : null;
}

/** Emails staff about a comment's first report, its first severe one, and when reports hide it. */
async function alertStaff(site: Site, id: string, reason: ReportReason, hid: boolean) {
  const { db, tellStaff, now = Date.now() } = site;
  if (!tellStaff) return;
  const open = await db
    .select({ reason: commentReport.reason })
    .from(commentReport)
    .where(and(eq(commentReport.commentId, id), isNull(commentReport.resolvedAt)));
  const level = hid
    ? "hidden"
    : alertLevel(
        open.map((r) => r.reason),
        reason,
      );
  if (!level) return;
  if (level === "new" && !(await countToday(db, "comment-alerts", SMALL_ALERTS_PER_DAY, now)))
    return;
  await tellStaff({ level, reason });
}

/** Returns the problem, if there is one. */
export async function reportComment(site: Site, person: Person, id: string, reason: unknown) {
  const { db, now = Date.now() } = site;
  if (!isCommentReason(reason)) return "Pick a reason.";
  if (!(await site.standing(person.id)).comments) return GONE;
  const [found] = await db
    .select({ shareId: comment.shareId })
    .from(comment)
    .innerJoin(user, eq(user.id, comment.userId))
    .where(
      and(eq(comment.id, id), not(eq(comment.userId, person.id)), visibleTo(db, person.id, now)),
    );
  if (!found || typeof (await placeFor(site, person.id, found.shareId)) === "string") return GONE;
  if (!(await countToday(db, `report:${person.id}`, COMMENT_LIMITS.reportsPerDay, now)))
    return "You've sent a lot of reports today. Try again tomorrow.";
  const added = await db
    .insert(commentReport)
    .values({ commentId: id, userId: person.id, reason, createdAt: new Date(now) })
    .onConflictDoNothing()
    .returning({ id: commentReport.commentId });
  if (!added.length) return;
  const hid = await hideIfNeeded(db, id, now);
  // The report counts even when no email goes out.
  await alertStaff(site, id, reason, hid).catch((error: unknown) =>
    console.error("Couldn't tell staff about a comment.", error),
  );
}

const MOST_REPORTED = 50;

/** For staff: comments with reports that nobody looked at, hidden ones first. */
export async function reportedComments(db: Database) {
  const rows = await db
    .select({
      id: comment.id,
      shareId: comment.shareId,
      userId: comment.userId,
      username: user.username,
      text: comment.text,
      state: comment.state,
      createdAt: comment.createdAt,
    })
    .from(comment)
    .innerJoin(user, eq(user.id, comment.userId))
    .where(exists(isOpen(db)))
    .orderBy(desc(eq(comment.state, "hidden")), desc(comment.createdAt))
    .limit(MOST_REPORTED);
  if (!rows.length) return [];
  const reports = await db
    .select()
    .from(commentReport)
    .where(
      and(
        inArray(
          commentReport.commentId,
          rows.map(({ id }) => id),
        ),
        isNull(commentReport.resolvedAt),
      ),
    )
    .orderBy(desc(commentReport.createdAt));
  return rows.map(({ createdAt, ...row }) => ({
    ...row,
    username: row.username ?? "",
    state: row.state as CommentState,
    at: createdAt.getTime(),
    reports: reports
      .filter((report) => report.commentId === row.id)
      .map((report) => ({ reason: report.reason, at: report.createdAt.getTime() })),
  }));
}

/** Staff take one down, reported or not. Its writer sees that it wasn't allowed. */
export async function removeComment(db: Database, id: string) {
  const [row] = await db.select().from(comment).where(eq(comment.id, id));
  if (row?.state === "deleted") return wipe(db, id);
  if (row?.state !== "shown" && row?.state !== "hidden") return GONE;
  await db.update(comment).set({ state: "refused", text: "" }).where(eq(comment.id, id));
  await db.delete(notification).where(eq(notification.commentId, id));
  await db.delete(commentReport).where(eq(commentReport.commentId, id));
}

/** Staff looked and leave it up, and later reports can't hide it. */
export async function keepComment(db: Database, id: string, now = Date.now()) {
  const [row] = await db.select().from(comment).where(eq(comment.id, id));
  if (!row) return GONE;
  if (row.state === "deleted") return wipe(db, id);
  await db
    .update(commentReport)
    .set({ resolvedAt: new Date(now) })
    .where(and(eq(commentReport.commentId, id), isNull(commentReport.resolvedAt)));
  await db
    .update(comment)
    .set({ state: "shown" })
    .where(and(eq(comment.id, id), eq(comment.state, "hidden")));
}

/** Everything about comments that one account made, for Download My Data. */
export async function commentDataOf(db: Database, userId: string) {
  const [comments, reports] = await Promise.all([
    db
      .select({
        shareId: comment.shareId,
        text: comment.text,
        state: comment.state,
        createdAt: comment.createdAt,
      })
      .from(comment)
      .where(eq(comment.userId, userId))
      .orderBy(desc(comment.createdAt)),
    db
      .select({
        commentId: commentReport.commentId,
        reason: commentReport.reason,
        createdAt: commentReport.createdAt,
      })
      .from(commentReport)
      .where(eq(commentReport.userId, userId))
      .orderBy(desc(commentReport.createdAt)),
  ]);
  return { comments, reports };
}

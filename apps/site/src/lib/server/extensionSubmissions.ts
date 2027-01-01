import { readBadge, type Badge } from "@sprocket/ui/lib/badges";
import { and, asc, count, desc, eq, inArray } from "void/db";
import { extensionSubmission, user } from "../../../db/schema.ts";
import { SUBMISSION_LIMITS, type SubmissionFields } from "../extensions/fields.ts";
import { visible } from "./follows.ts";
import type { Database } from "./notify.ts";
import { publicName } from "./publicName.ts";

export const MOST_WAITING = 3;

/** Returns the problem, if there is one. */
export async function submitExtension(
  db: Database,
  userId: string,
  fields: SubmissionFields,
  now = Date.now(),
): Promise<string | undefined> {
  const waiting = await db
    .select({ url: extensionSubmission.url })
    .from(extensionSubmission)
    .where(and(eq(extensionSubmission.userId, userId), eq(extensionSubmission.status, "waiting")));
  if (waiting.some(({ url }) => url === fields.url)) return "You already submitted this file.";
  if (waiting.length >= MOST_WAITING)
    return `You can have ${MOST_WAITING} extensions waiting for review at a time.`;
  await db.insert(extensionSubmission).values({
    id: crypto.randomUUID(),
    userId,
    ...fields,
    status: "waiting",
    answer: "",
    createdAt: new Date(now),
  });
  return undefined;
}

/** Someone's own, newest first. Also for Download My Data. */
export async function submissionsOf(db: Database, userId: string) {
  const rows = await db
    .select({
      id: extensionSubmission.id,
      name: extensionSubmission.name,
      url: extensionSubmission.url,
      repository: extensionSubmission.repository,
      notes: extensionSubmission.notes,
      status: extensionSubmission.status,
      answer: extensionSubmission.answer,
      createdAt: extensionSubmission.createdAt,
      answeredAt: extensionSubmission.answeredAt,
    })
    .from(extensionSubmission)
    .where(eq(extensionSubmission.userId, userId))
    .orderBy(desc(extensionSubmission.createdAt));
  return rows.map(({ createdAt, answeredAt, ...row }) => ({
    ...row,
    createdAt: createdAt.getTime(),
    answeredAt: answeredAt?.getTime() ?? null,
  }));
}

/** Takes one back while it waits. */
export async function withdrawSubmission(db: Database, userId: string, id: string) {
  await db
    .delete(extensionSubmission)
    .where(
      and(
        eq(extensionSubmission.id, id),
        eq(extensionSubmission.userId, userId),
        eq(extensionSubmission.status, "waiting"),
      ),
    );
}

export async function waitingCount(db: Database) {
  const [row] = await db
    .select({ waiting: count() })
    .from(extensionSubmission)
    .where(eq(extensionSubmission.status, "waiting"));
  return row?.waiting ?? 0;
}

/** Staff's answer. Returns the problem, if there is one. */
export async function answerSubmission(
  db: Database,
  id: string,
  approved: boolean,
  answer: string,
  now = Date.now(),
): Promise<string | undefined> {
  const text = answer.trim();
  if (!approved && !text) return "Say why.";
  if (text.length > SUBMISSION_LIMITS.answer) return "The answer is too long.";
  const rows = await db
    .update(extensionSubmission)
    .set({ status: approved ? "approved" : "refused", answer: text, answeredAt: new Date(now) })
    .where(and(eq(extensionSubmission.id, id), eq(extensionSubmission.status, "waiting")))
    .returning({ id: extensionSubmission.id });
  return rows.length ? undefined : "It was already answered or taken back.";
}

export interface Publisher {
  username: string;
  /** Only for an adult who shows it on their profile. */
  name: string | null;
  badge: Badge | null;
}

/** Who submitted each approved file, for the ones whose profile other people can see. */
export async function publishersOf(
  db: Database,
  urls: string[],
  now = Date.now(),
): Promise<Record<string, Publisher>> {
  if (!urls.length) return {};
  const rows = await db
    .select({
      url: extensionSubmission.url,
      id: user.id,
      name: user.name,
      username: user.username,
      badge: user.badge,
      ageGroup: user.ageGroup,
      profile: user.profile,
    })
    .from(extensionSubmission)
    .innerJoin(user, eq(user.id, extensionSubmission.userId))
    .where(
      and(
        inArray(extensionSubmission.url, urls),
        eq(extensionSubmission.status, "approved"),
        visible(db, now),
      ),
    )
    // The last one approved counts.
    .orderBy(asc(extensionSubmission.answeredAt));
  return Object.fromEntries(
    rows.flatMap(({ url, username, badge, ...person }) =>
      username
        ? [[url, { username, name: publicName({ ...person, badge }), badge: readBadge(badge) }]]
        : [],
    ),
  );
}

import { and, asc, count, eq, isNull } from "void/db";
import { env } from "void/env";
import { courseNotice, user } from "../../../db/schema.ts";
import { MailFull, type Mail } from "./email.ts";
import type { Database } from "./notify.ts";

/** Most of a day's emails stay free for passwords. */
const A_DAY = 25;

/** Development always has the courses. */
export const coursesOpen = () => import.meta.env.DEV || env.COURSES_OPEN === "true";

export async function wantsNotice(db: Database, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ n: count() })
    .from(courseNotice)
    .where(eq(courseNotice.userId, userId));
  return !!row?.n;
}

export async function setNotice(db: Database, userId: string, on: boolean, now = Date.now()) {
  if (on)
    await db
      .insert(courseNotice)
      .values({ userId, createdAt: new Date(now) })
      .onConflictDoNothing();
  else await db.delete(courseNotice).where(eq(courseNotice.userId, userId));
}

/** Tells everyone who asked that the courses are open, some each day. */
export async function sendCourseNotices(
  db: Database,
  send: (mail: Mail) => Promise<void>,
  site: string,
  now = Date.now(),
): Promise<number> {
  const next = await db
    .select({ userId: courseNotice.userId, email: user.email })
    .from(courseNotice)
    .innerJoin(user, eq(user.id, courseNotice.userId))
    .where(and(isNull(courseNotice.sentAt), eq(user.emailVerified, true)))
    .orderBy(asc(courseNotice.createdAt))
    .limit(A_DAY);
  let sent = 0;
  for (const { userId, email } of next) {
    try {
      await send({
        kind: "waitlist",
        to: email,
        subject: "Sprocket's courses are open",
        text: `You asked us to tell you when Sprocket's courses open. They're open now:
${site}/academy

This is the only email about it.`,
      });
    } catch (error) {
      if (!(error instanceof MailFull)) console.error("Couldn't send a course notice.", error);
      break;
    }
    await db
      .update(courseNotice)
      .set({ sentAt: new Date(now) })
      .where(eq(courseNotice.userId, userId));
    sent++;
  }
  return sent;
}

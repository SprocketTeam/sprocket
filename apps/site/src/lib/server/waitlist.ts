import { and, asc, count, db, eq, gt, isNull } from "void/db";
import { user, waitlist } from "../../../db/schema.ts";
import { canEmail, sendEmail } from "./email.ts";
import { signUpsClosed } from "./signUpSwitch.ts";
import { accountLimit, siteOrigin } from "./settings.ts";
import { INVITE_DAYS } from "./signUpRoom.ts";

/** Most of a day's emails stay free for passwords. */
const A_DAY = 25;

/** Tells the people who waited longest that they can sign up. The daily job runs it, and so does opening sign-ups. */
export async function inviteWaiting(): Promise<number> {
  if (!canEmail() || (await signUpsClosed(db))) return 0;
  // Not `roomLeft`, which needs the sign-up code, and `server.ts` can't load that.
  const [users] = await db.select({ n: count() }).from(user);
  const [held] = await db
    .select({ n: count() })
    .from(waitlist)
    .where(gt(waitlist.invitedAt, new Date(Date.now() - INVITE_DAYS * 24 * 60 * 60 * 1000)));
  const room = accountLimit() - users!.n - held!.n;
  if (room <= 0) return 0;
  const next = await db
    .select()
    .from(waitlist)
    .where(isNull(waitlist.invitedAt))
    .orderBy(asc(waitlist.createdAt))
    .limit(Math.min(room, A_DAY));
  let sent = 0;
  for (const { id, email } of next) {
    try {
      await sendEmail({
        kind: "waitlist",
        to: email,
        subject: "You can create your Sprocket account now",
        text: `You asked us to tell you when you can create a Sprocket account. You can now, with this email address:
${siteOrigin()}/signup?invited

We hold your place for ${INVITE_DAYS} days.`,
      });
    } catch (error) {
      console.error("Couldn't invite someone from the waitlist.", error);
      break;
    }
    await db
      .update(waitlist)
      .set({ invitedAt: new Date() })
      .where(and(eq(waitlist.id, id), isNull(waitlist.invitedAt)));
    sent++;
  }
  return sent;
}

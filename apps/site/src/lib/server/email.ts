import { DOMAIN, PRODUCT } from "@sprocket/course";
import { db, lt, sql } from "void/db";
import { env } from "void/env";
import { mailDay } from "../../../db/schema.ts";

export type MailKind = "password" | "verify" | "notice" | "child" | "staff" | "waitlist";

export interface Mail {
  to: string;
  subject: string;
  text: string;
  kind: MailKind;
}

/**
 * Resend's free plan sends 100 a day. Each kind stops once the day's total reaches its number, so
 * a password can still be reset on a day when many people sign up.
 */
const MAIL_ROOM: Record<MailKind, number> = {
  password: 100,
  notice: 95,
  verify: 85,
  child: 75,
  staff: 70,
  waitlist: 40,
};

export class MailFull extends Error {
  override name = "MailFull";
}

// Development has made-up accounts, so it only sends when it's asked to.
const key = () =>
  import.meta.env.DEV && env.EMAIL_IN_DEV !== "true" ? undefined : env.RESEND_API_KEY || undefined;

/** Whether an email would get to someone. In development they go to `logs/dev.log`. */
export const canEmail = () => import.meta.env.DEV || !!key();

/** Through Resend's free plan: Cloudflare's only sends to our own addresses. */
export async function sendEmail({ to, subject, text, kind }: Mail) {
  const apiKey = key();
  if (!apiKey) {
    if (!import.meta.env.DEV) throw new Error("RESEND_API_KEY isn't set.");
    console.info(`Email to ${to}: ${subject}\n${text}`);
    return;
  }
  const [today] = await db
    .insert(mailDay)
    .values({ day: new Date().toISOString().slice(0, 10), sent: 1 })
    .onConflictDoUpdate({
      target: mailDay.day,
      set: { sent: sql`${mailDay.sent} + 1` },
      // Without room nothing is counted, or refused emails would use up the other kinds' room.
      setWhere: lt(mailDay.sent, MAIL_ROOM[kind]),
    })
    .returning({ sent: mailDay.sent });
  if (!today) throw new MailFull("Too many emails were sent today.");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ from: `${PRODUCT} <noreply@${DOMAIN}>`, to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`The email service answered ${response.status}.`);
}

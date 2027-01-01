import { sendEmail } from "./email.ts";
import type { StaffNeed } from "../staff/permissions.ts";
import { staffFor } from "./staffOnly.ts";

/** Sends one email to everyone on staff who may do something about it. `failed` is true when none got through. */
export async function emailStaff(mail: { subject: string; text: string }, need: StaffNeed) {
  const to = await staffFor(need);
  const sent = await Promise.allSettled(
    to.map((email) => sendEmail({ to: email, ...mail, kind: "staff" })),
  );
  const failed = sent.filter((s) => s.status === "rejected");
  for (const { reason } of failed) console.error("Couldn't email staff about something.", reason);
  return { sent: to.length - failed.length, failed: to.length > 0 && failed.length === to.length };
}

import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { emailStaff } from "#lib/server/emailStaff.ts";
import {
  answerSubmission,
  submissionsOf,
  submitExtension,
  waitingCount,
  withdrawSubmission,
} from "#lib/server/extensionSubmissions.ts";
import { getRequest, keepPrivate, originOf, signInFirst } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { submissionsPage } from "#lib/server/staffLists.ts";
import { staffOnly } from "#lib/server/staffOnly.ts";
import { standingOf } from "#lib/server/standing.ts";
import { readList, SUBMISSION_VIEWS } from "#lib/staff/views.ts";
import { readSubmission } from "./fields.ts";

/** Why this account can't submit one, if it can't. */
async function refusal(user: { id: string; emailVerified: boolean }) {
  if (!user.emailVerified) return "email" as const;
  return (await standingOf(user.id)).meets ? undefined : ("account" as const);
}

export const loadSubmissions = createServerFn()
  .validator((path: string) => String(path))
  .handler(async ({ data: path }) => {
    const session = await sessionOf(getRequest());
    if (!session) return signInFirst(path);
    keepPrivate();
    return {
      refused: await refusal(session.user),
      submissions: await submissionsOf(db, session.user.id),
    };
  });

export type OwnSubmission = Awaited<ReturnType<typeof submissionsOf>>[number];

/** One email for the first one waiting; the rest are on the staff page by then. */
async function tellStaff(origin: string) {
  if ((await waitingCount(db)) !== 1) return;
  await emailStaff(
    {
      subject: "An extension is waiting for review",
      text: `Someone submitted an extension.\n\n${origin}/dashboard/staff/extensions`,
    },
    "extensions",
  );
}

export const submit = createServerFn({ method: "POST" })
  .validator((data: unknown): unknown => data)
  .handler(async ({ data }): Promise<{ problem?: string }> => {
    const request = getRequest();
    const session = await sessionOf(request);
    if (!session) return { problem: "Sign in first." };
    if (await refusal(session.user)) return { problem: "This account can't submit extensions." };
    const read = readSubmission(data);
    if ("problem" in read) return read;
    const problem = await submitExtension(db, session.user.id, read.fields);
    if (!problem) await tellStaff(originOf(request));
    return { problem };
  });

export const withdraw = createServerFn({ method: "POST" })
  .validator((id: string) => String(id))
  .handler(async ({ data: id }) => {
    const session = await sessionOf(getRequest());
    if (session) await withdrawSubmission(db, session.user.id, id);
  });

export const loadStaffSubmissions = createServerFn()
  .validator((asked: unknown) => readList(SUBMISSION_VIEWS, asked))
  .handler(async ({ data }) => {
    await staffOnly("extensions");
    return { asked: data, ...(await submissionsPage(db, data)) };
  });

export type StaffSubmission = Awaited<
  ReturnType<typeof loadStaffSubmissions>
>["submissions"][number];

export const answer = createServerFn({ method: "POST" })
  // The handler reads it, because a validator that refuses it would answer before the staff check.
  .validator((data: { id: string; approved: boolean; answer: string }): unknown => data)
  .handler(async ({ data }): Promise<{ problem?: string }> => {
    await staffOnly("extensions");
    const { id, approved, answer: text } = (data ?? {}) as Record<string, unknown>;
    if (typeof id !== "string" || typeof approved !== "boolean" || typeof text !== "string")
      return { problem: "Pick what to do." };
    return { problem: await answerSubmission(db, id, approved, text) };
  });

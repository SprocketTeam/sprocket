import { SHARE_ID } from "@sprocket/course";
import { createServerFn } from "@tanstack/react-start";
import { emailStaff } from "#lib/server/emailStaff.ts";
import * as comments from "#lib/server/comments.ts";
import { getRequest, keepPrivate } from "#lib/server/page.ts";
import { mayDo } from "#lib/server/staffOnly.ts";
import { sessionOf } from "#lib/server/session.ts";
import { commentMail, type CommentAlert } from "#lib/server/staffAlert.ts";
import { checker } from "#lib/server/textModel.ts";
import type { CommentList } from "./comments.ts";
import { site } from "./live.ts";

const SIGN_IN = { problem: "Sign in first." };

async function person() {
  const user = (await sessionOf(getRequest()))?.user;
  return user
    ? { id: user.id, username: user.username ?? "", staff: await mayDo(user, "reports") }
    : null;
}

const strings = <K extends string>(data: Partial<Record<K, unknown>>, ...keys: K[]) =>
  Object.fromEntries(
    keys.map((key) => {
      const value = data[key];
      return [key, typeof value === "string" ? value.slice(0, 5000) : ""];
    }),
  ) as Record<K, string>;

export const loadComments = createServerFn()
  .validator((data: { shareId: string; after?: string }) => strings(data, "shareId", "after"))
  .handler(async ({ data }): Promise<CommentList> => {
    keepPrivate();
    if (!SHARE_ID.test(data.shareId)) return { state: "off" };
    return comments.listComments(site, await person(), data.shareId, data.after || null);
  });

export const sendComment = createServerFn({ method: "POST" })
  .validator((data: { shareId: string; text: string }) => strings(data, "shareId", "text"))
  .handler(async ({ data }): Promise<comments.Posted> => {
    const writer = await person();
    if (!writer) return SIGN_IN;
    if (!SHARE_ID.test(data.shareId)) return { problem: "This project isn't shared anymore." };
    return comments.postComment(site, checker, writer, data.shareId, data.text);
  });

export const deleteComment = createServerFn({ method: "POST" })
  .validator((data: { id: string }) => strings(data, "id"))
  .handler(async ({ data }): Promise<{ problem?: string }> => {
    const who = await person();
    if (!who) return SIGN_IN;
    return { problem: (await comments.deleteComment(site, who, data.id)) ?? undefined };
  });

export const reportComment = createServerFn({ method: "POST" })
  .validator((data: { id: string; reason: string }) => strings(data, "id", "reason"))
  .handler(async ({ data }): Promise<{ problem?: string }> => {
    const who = await person();
    if (!who) return SIGN_IN;
    const { origin } = new URL(getRequest().url);
    const telling = {
      ...site,
      tellStaff: (alert: CommentAlert) => emailStaff(commentMail(alert, origin), "reports"),
    };
    return { problem: await comments.reportComment(telling, who, data.id, data.reason) };
  });

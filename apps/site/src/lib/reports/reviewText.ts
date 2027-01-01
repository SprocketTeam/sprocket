import { shareUrl } from "@sprocket/course";
import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { site } from "#lib/comments/live.ts";
import { commentApproved } from "#lib/server/comments.ts";
import { getRequest, originOf } from "#lib/server/page.ts";
import { staffOnly } from "#lib/server/staffOnly.ts";
import { askStudio } from "#lib/server/studio.ts";
import { decide, waitingTexts, type TellStudio } from "#lib/server/textReview.ts";

/** For the Reports page's loader. */
export const loadTextReviews = createServerFn().handler(async () => {
  const request = getRequest();
  await staffOnly("reports");
  const origin = originOf(request);
  return (await waitingTexts(db)).map(({ targetId, shareId, createdAt, ...row }) => ({
    ...row,
    at: createdAt.getTime(),
    url:
      row.kind === "bio"
        ? `/@${row.username}`
        : shareUrl(row.kind === "comment" ? (shareId ?? "") : targetId, origin),
  }));
});

export type WaitingText = Awaited<ReturnType<typeof loadTextReviews>>[number];

const tellStudio: TellStudio = async (name) => {
  const response = await askStudio("name", { method: "POST", body: JSON.stringify(name) });
  const { status } = ((await response?.json().catch(() => null)) ?? {}) as { status?: unknown };
  return status === "done" || status === "changed" ? status : "failed";
};

// It's approved either way, so a studio that doesn't answer only costs the owner a notification.
const tellOwner = (id: string) =>
  commentApproved(site, id).catch((error: unknown) =>
    console.error("Couldn't tell someone about a comment.", error),
  );

export const answerTextReview = createServerFn({ method: "POST" })
  // The handler reads it, because a validator that refuses it would answer before the staff check.
  .validator((data: { id: string; approved: boolean }): unknown => data)
  .handler(async ({ data }): Promise<{ problem?: string }> => {
    await staffOnly("reports");
    const { id, approved } = (data ?? {}) as Record<string, unknown>;
    if (typeof id !== "string" || typeof approved !== "boolean")
      return { problem: "Pick what to do." };
    return { problem: await decide(db, id, approved, tellStudio, tellOwner) };
  });

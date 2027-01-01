import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { PageError } from "#lib/pageError.ts";
import { isChild } from "#lib/server/childAccounts.ts";
import { coursesOpen, setNotice, wantsNotice } from "#lib/server/courses.ts";
import { mayDo } from "#lib/server/staffOnly.ts";
import { getRequest } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { fromStudio } from "#lib/server/studio.ts";

/** The lessons that someone finished, and whether the courses are open to them, for every page with courses. */
export const finishedLessons = createServerFn().handler(async () => {
  const request = getRequest();
  const session = await sessionOf(request).catch(() => null);
  const user = session?.user;
  const open = coursesOpen() || (await mayDo(user, "courses"));
  const [academy, asked] = await Promise.all([
    user && open ? fromStudio<{ done?: string[] }>(request, "/api/academy") : null,
    user && !open ? wantsNotice(db, user.id) : false,
  ]);
  return {
    done: academy?.done ?? [],
    open,
    /** Whether they get an email when the courses open. A child's account has no email. */
    notice: user && isChild(user) ? null : asked,
  };
});

export type Learning = Awaited<ReturnType<typeof finishedLessons>>;

export const askForNotice = createServerFn({ method: "POST" })
  .validator((on: unknown) => on === true)
  .handler(async ({ data: on }) => {
    const user = (await sessionOf(getRequest()))?.user;
    if (!user) throw new PageError(401, "Sign in first.");
    if (isChild(user)) throw new PageError(403, "This account doesn't have an email.");
    await setNotice(db, user.id, on);
  });

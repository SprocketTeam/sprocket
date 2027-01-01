import { projectFileUrl, shareFileUrl, shareUrl, studioUrl } from "@sprocket/course";
import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { count, db, eq, inArray, isNull } from "void/db";
import { user, waitlist } from "../../../db/schema.ts";
import { tidyUsername } from "#lib/account/username.ts";
import { auth } from "#lib/server/auth.ts";
import { PARENT_EMAIL_REASON } from "#lib/server/bans.ts";
import { orProblem } from "#lib/server/bansSession.ts";
import { keepComment, removeComment, reportedComments } from "#lib/server/comments.ts";
import { sendEmail } from "#lib/server/email.ts";
import { dismissProfile, reportedProfiles } from "#lib/server/profileReports.ts";
import { getRequest, originOf } from "#lib/server/page.ts";
import { childByUsername, suspendedMail } from "#lib/server/parentEmail.ts";
import { closeSignUps, openSignUps, signUpsClosed } from "#lib/server/signUpSwitch.ts";
import { bansPage, staffUser, usersPage, withoutOrganizations } from "#lib/server/staffLists.ts";
import { staffOnly } from "#lib/server/staffOnly.ts";
import { fromStudio } from "#lib/server/studio.ts";
import { newUsername } from "#lib/server/usernames.ts";
import { inviteWaiting } from "#lib/server/waitlist.ts";
import { readList, USER_VIEWS } from "#lib/staff/views.ts";
import { needOf } from "#lib/staff/actions.ts";
import type { Reported } from "./reported.ts";
import { loadTextReviews } from "./reviewText.ts";

// What staff see and do about reports and accounts. Each function checks who asks.

/** D1 takes 100 values in one query. */
const MOST_REPORTERS = 90;

export const loadReports = createServerFn().handler(async () => {
  const request = getRequest();
  const { may } = await staffOnly("reports");
  const [found, comments, profiles] = await Promise.all([
    fromStudio<{ projects: Reported[] }>(request, "/api/reports"),
    reportedComments(db),
    reportedProfiles(db),
  ]);
  const origin = originOf(request);
  const reporterIds = [
    ...new Set(
      found?.projects.flatMap((p) => p.reports.flatMap((r) => (r.open && r.reporterId) || [])),
    ),
  ].slice(0, MOST_REPORTERS);
  const names = new Map(
    reporterIds.length
      ? (
          await db
            .select({ id: user.id, username: user.username })
            .from(user)
            .where(inArray(user.id, reporterIds))
        ).map((row) => [row.id, row.username ?? "Someone without a username"])
      : [],
  );
  const { owners } = await auth().api.reviewBans({
    headers: request.headers,
    body: {
      userIds: [
        ...new Set([
          ...(found?.projects.flatMap((p) => p.userId ?? []) ?? []),
          ...reporterIds,
          ...comments.map((c) => c.userId),
          ...profiles.map((p) => p.userId),
        ]),
      ],
    },
  });
  return {
    mayBan: may("bans"),
    projects:
      found?.projects.map(({ pass, ...p }) => ({
        ...p,
        // The page is gone for everyone while it's hidden or taken down, but staff can open the file.
        copy: pass ? projectFileUrl(`${shareFileUrl(p.id, origin)}?pass=${pass}`, origin) : null,
        reports: p.reports.map(({ reporterId, ...report }) => {
          const owner = owners.find((found) => found.userId === reporterId);
          const username = reporterId && names.get(reporterId);
          return {
            ...report,
            copy:
              pass && report.kept && report.version !== p.version
                ? projectFileUrl(
                    `${shareFileUrl(p.id, origin)}?pass=${pass}&version=${report.version}`,
                    origin,
                  )
                : null,
            reporter: owner && username ? { username, owner } : null,
          };
        }),
        url: shareUrl(p.id, origin),
        owner: owners.find((owner) => owner.userId === p.userId) ?? null,
      })) ?? null,
    comments: comments.map(({ shareId, userId, ...comment }) => ({
      ...comment,
      url: shareUrl(shareId, origin),
      owner: owners.find((owner) => owner.userId === userId) ?? null,
    })),
    profiles: profiles.map((profile) => ({
      ...profile,
      owner: owners.find((owner) => owner.userId === profile.userId) ?? null,
    })),
    reviews: await loadTextReviews(),
  };
});

export const loadUsers = createServerFn()
  .validator((asked: unknown) => readList(USER_VIEWS, asked))
  .handler(async ({ data }) => {
    const { may } = await staffOnly("users");
    const elevated = may("elevated");
    // Which organization someone is in is only for elevated ones.
    const { view, ...asked } =
      elevated || data.view !== "managed" ? data : { ...data, view: "all" as const };
    const [closed, [waiting], found] = await Promise.all([
      elevated && signUpsClosed(db),
      elevated ? db.select({ n: count() }).from(waitlist).where(isNull(waitlist.invitedAt)) : [],
      view === "banned"
        ? bansPage(db, asked).then((page) => ({ ...page, people: [] }))
        : usersPage(db, { ...asked, view }).then((page) => ({
            ...page,
            people: elevated ? page.people : page.people.map(withoutOrganizations),
            bans: [],
          })),
    ]);
    return {
      /** Null for someone who can't open and close them. */
      signUps: elevated ? { closed, waiting: waiting?.n ?? 0 } : null,
      elevated,
      mayBan: may("bans"),
      asked: { ...asked, view },
      ...found,
    };
  });

export const loadUser = createServerFn()
  .validator((id: unknown) => String(id))
  .handler(async ({ data: id }) => {
    const { may } = await staffOnly("users");
    const [person, { owners }] = await Promise.all([
      staffUser(db, id),
      auth().api.reviewBans({ headers: getRequest().headers, body: { userIds: [id] } }),
    ]);
    if (!person) throw notFound({ data: "This account doesn't exist." });
    return {
      ...(may("elevated") ? person : withoutOrganizations(person)),
      owner: owners[0]!,
      mayBan: may("bans"),
      mayReset: may("reports"),
      mayMark: may("elevated"),
    };
  });

export interface Result {
  problem?: string;
  note?: string;
}

export const act = createServerFn({ method: "POST" })
  // The handler reads it, because a validator that refuses it would answer before the staff check.
  .validator((form: FormData): unknown => form)
  .handler(async ({ data: form }): Promise<Result> => {
    const request = getRequest();
    if (!(form instanceof FormData)) {
      await staffOnly("elevated");
      return { problem: "Pick what to do." };
    }
    const text = (name: string) => {
      const value = form.get(name);
      return typeof value === "string" ? value : undefined;
    };
    const action = text("action");
    await staffOnly(needOf(action));
    const { headers } = request;
    if (action === "week" || action === "ban") {
      const answer = await orProblem(
        auth().api.giveBan({
          headers,
          body: {
            userId: text("userId") ?? "",
            kind: action === "week" ? "sharing" : "account",
            reason: text("reason") ?? "",
          },
        }),
      );
      if ("problem" in answer) return answer;
      const { emailed, accounts } = answer.did;
      const done = action === "week" ? "Sharing is off for a week" : "Banned";
      const others = accounts > 1 ? `, for ${accounts} accounts with the same email` : "";
      const mail =
        emailed === null
          ? " The account has no email."
          : emailed
            ? ""
            : " The email to tell them wasn't sent.";
      return { note: `${done}${others}.${mail}` };
    }
    if (action === "parent-email") {
      const child = await childByUsername(db, tidyUsername(text("username") ?? ""));
      if (!child?.username)
        return { problem: "No parent or guardian allowed an account with that username." };
      const answer = await orProblem(
        auth().api.giveBan({
          headers,
          body: { userId: child.id, kind: "account", reason: PARENT_EMAIL_REASON },
        }),
      );
      if ("problem" in answer) return answer;
      const emailed = await sendEmail(suspendedMail(child.email, child.username)).then(
        () => true,
        (error: unknown) => {
          console.error("Couldn't email about a suspended child's account.", error);
          return false;
        },
      );
      return { note: `Suspended.${emailed ? "" : " The email to tell them wasn't sent."}` };
    }
    if (action === "close-sign-ups") {
      await closeSignUps(db);
      return { note: "Sign-ups are closed." };
    }
    if (action === "open-sign-ups") {
      await openSignUps(db);
      const told = await inviteWaiting();
      return { note: `Sign-ups are open. Emails sent to the waitlist: ${told}.` };
    }
    if (action === "lift") {
      const answer = await orProblem(
        auth().api.liftBan({ headers, body: { id: text("id") ?? "" } }),
      );
      return "problem" in answer ? answer : { note: "Lifted." };
    }
    if (action === "remove-comment" || action === "keep-comment") {
      const answer = action === "keep-comment" ? keepComment : removeComment;
      return { problem: (await answer(db, text("id") ?? "")) ?? undefined };
    }
    if (action === "dismiss-profile") {
      await dismissProfile(db, text("id") ?? "");
      return {};
    }
    let rename: { id: string; username: string; newUsername: string } | undefined;
    if (action === "username") {
      const username = tidyUsername(text("username") ?? "");
      const [found] = await db
        .select({ id: user.id, username: user.username })
        .from(user)
        .where(eq(user.username, username))
        .limit(1);
      if (!found) return { problem: `Nobody has the username ${username}.` };
      // As it's saved, because the studio compares the capitals.
      rename = {
        id: found.id,
        username: found.username ?? username,
        newUsername: newUsername(),
      };
    }
    const response = await fetch(`${studioUrl(originOf(request))}/api/reports`, {
      method: "POST",
      headers: {
        cookie: request.headers.get("cookie") ?? "",
        "content-type": "application/json",
      },
      body: JSON.stringify(
        rename
          ? { action, username: rename.username, newUsername: rename.newUsername }
          : { action, id: text("id"), reason: text("reason") },
      ),
    }).catch(() => null);
    if (response?.ok) {
      // Last, so a studio that didn't answer leaves the old name to try again with.
      if (rename)
        await db
          .update(user)
          .set({ username: rename.newUsername, updatedAt: new Date() })
          .where(eq(user.id, rename.id));
      return {};
    }
    const body = (await response?.json().catch(() => null)) as { error?: string } | null;
    return { problem: body?.error ?? "Couldn't reach Sprocket Studio." };
  });

import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { tidyUsername } from "#lib/account/username.ts";
import { PageError } from "#lib/pageError.ts";
import {
  blockPerson,
  followPerson,
  removeFollower,
  unblockNamed,
  unblockPerson,
  unfollowPerson,
  type Outcome,
} from "#lib/server/follows.ts";
import { notificationList } from "#lib/server/notificationList.ts";
import { markRead, unreadCount } from "#lib/server/notifications.ts";
import { getRequest, keepPrivate } from "#lib/server/page.ts";
import { markSeen, setOffline, setOfflineAllowed } from "#lib/server/presence.ts";
import { sessionOf } from "#lib/server/session.ts";

async function viewer(): Promise<string> {
  const session = await sessionOf(getRequest());
  if (!session) throw new PageError(401, "Sign in first.");
  return session.user.id;
}

const PROBLEMS: Record<Exclude<Outcome, "done">, [number, string]> = {
  missing: [404, "There's no profile here."],
  refused: [403, "Your account can't do this."],
  limit: [429, "You did this too many times today. Try again tomorrow."],
  full: [409, "Your list is full. Remove someone first."],
};

function check(outcome: Outcome) {
  if (outcome !== "done") throw new PageError(...PROBLEMS[outcome]);
}

const fields = (data: unknown) => (data ?? {}) as Record<string, unknown>;

export type PersonAction = "follow" | "unfollow" | "remove" | "block" | "unblock";

export const changePerson = createServerFn({ method: "POST" })
  .validator((data: { action: PersonAction; username: string }): unknown => data)
  .handler(async ({ data }) => {
    const id = await viewer();
    const { action, username: typed } = fields(data);
    const username = typeof typed === "string" ? tidyUsername(typed) : "";
    if (!username) throw new PageError(400, "Send a username.");
    if (action === "follow") {
      check(await followPerson(db, id, username));
      // Nothing was saved while they followed nobody.
      await markSeen(db, id);
    } else if (action === "block") check(await blockPerson(db, id, username));
    else if (action === "unfollow") await unfollowPerson(db, id, username);
    else if (action === "remove") await removeFollower(db, id, username);
    else if (action === "unblock") await unblockNamed(db, id, username);
    else throw new PageError(400, "Pick what to do.");
  });

/** From Account, where someone whose profile is hidden now has no username. */
export const unblock = createServerFn({ method: "POST" })
  .validator((data: { id: string }): unknown => data)
  .handler(async ({ data }) => {
    const { id } = fields(data);
    if (typeof id !== "string") throw new PageError(400, "Pick who to unblock.");
    await unblockPerson(db, await viewer(), id);
  });

export const appearOffline = createServerFn({ method: "POST" })
  .validator((data: { offline: boolean }): unknown => data)
  .handler(async ({ data }) => {
    const { offline } = fields(data);
    if (typeof offline !== "boolean") throw new PageError(400, "Pick yes or no.");
    check(await setOffline(db, await viewer(), offline));
  });

export const allowOffline = createServerFn({ method: "POST" })
  .validator((data: { organizationId: string; allowed: boolean }): unknown => data)
  .handler(async ({ data }) => {
    const { organizationId, allowed } = fields(data);
    if (typeof organizationId !== "string" || typeof allowed !== "boolean")
      throw new PageError(400, "Pick yes or no.");
    const outcome = await setOfflineAllowed(db, organizationId, await viewer(), allowed);
    if (outcome === "missing") throw notFound();
    check(outcome);
  });

/** What an open page asks every few minutes, which also keeps its reader online. */
export const checkIn = createServerFn().handler(async (): Promise<number | null> => {
  keepPrivate();
  const id = (await sessionOf(getRequest()))?.user.id;
  if (!id) return null;
  const [unread] = await Promise.all([unreadCount(db, id), markSeen(db, id)]);
  return unread;
});

/** The newest few, for the header. */
export const latestNotifications = createServerFn().handler(async () => {
  keepPrivate();
  return notificationList(await viewer(), 1, 6);
});

export const readNotifications = createServerFn({ method: "POST" })
  .validator((data: { id: string } | { until: number }): unknown => data)
  .handler(async ({ data }) => {
    const { id, until } = fields(data);
    const me = await viewer();
    if (typeof id === "string") await markRead(db, me, { id });
    else if (typeof until === "number" && Number.isSafeInteger(until))
      await markRead(db, me, { until });
    else throw new PageError(400, "Pick a notification.");
  });

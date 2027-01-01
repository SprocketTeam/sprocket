import { and, count, desc, eq, exists, inArray, isNull, lte, or, sql } from "void/db";
import {
  comment,
  follow,
  notification,
  projectLike,
  team,
  teamInvite,
  user,
} from "../../../db/schema.ts";
import { readBadge } from "@sprocket/ui/lib/badges";
import { isTeamKind, NOTIFICATION_KINDS, type NotificationKind } from "../people/notifications.ts";
import { colorOf, meets, notBlocked, visible } from "./follows.ts";
import type { Database } from "./notify.ts";
import type { AskShared } from "./sharedProjects.ts";

// The notifications list (ADR 0088). `notify.ts` writes them.

export const PAGE = 30;
export const MOST_UNREAD = 100;

const one = { one: sql`1` };
const TEAM_KINDS = NOTIFICATION_KINDS.filter(isTeamKind);

/** Only what is still true, from people they could look up. Undoing a follow or like takes its notification away. */
const shown = (db: Database, userId: string, teen: boolean, now: number) =>
  and(
    eq(notification.userId, userId),
    // Whoever invites someone shows their username to them, also when their profile is hidden.
    or(visible(db, now), and(inArray(notification.kind, TEAM_KINDS), meets(db, now))),
    notBlocked(db, userId),
    or(
      and(
        eq(notification.kind, "team-invite"),
        exists(
          db
            .select(one)
            .from(teamInvite)
            .innerJoin(team, eq(team.id, teamInvite.teamId))
            .where(
              and(
                eq(teamInvite.teamId, notification.shareId),
                eq(teamInvite.userId, userId),
                eq(team.ownerId, notification.actorId),
              ),
            ),
        ),
      ),
      and(
        eq(notification.kind, "team-owner"),
        exists(
          db
            .select(one)
            .from(team)
            .where(
              and(
                eq(team.id, notification.shareId),
                eq(team.handTo, userId),
                eq(team.ownerId, notification.actorId),
              ),
            ),
        ),
      ),
      and(
        eq(notification.kind, "follow"),
        exists(
          db
            .select(one)
            .from(follow)
            .where(and(eq(follow.followerId, notification.actorId), eq(follow.followedId, userId))),
        ),
      ),
      and(
        eq(notification.kind, "like"),
        exists(
          db
            .select(one)
            .from(projectLike)
            .where(
              and(
                eq(projectLike.shareId, notification.shareId),
                eq(projectLike.userId, notification.actorId),
              ),
            ),
        ),
      ),
      // Teens never see comments (ADR 0090).
      teen
        ? undefined
        : and(
            eq(notification.kind, "comment"),
            exists(
              db
                .select(one)
                .from(comment)
                .where(and(eq(comment.id, notification.commentId), eq(comment.state, "shown"))),
            ),
          ),
    ),
  );

/** Null for an account that takes no part in any of it. */
async function reader(db: Database, userId: string, now: number) {
  const [row] = await db
    .select({ ageGroup: user.ageGroup })
    .from(user)
    .where(and(eq(user.id, userId), meets(db, now)));
  return row ? { teen: row.ageGroup === "teen" } : null;
}

/** Up to `MOST_UNREAD`. Null for an account that has no notifications. */
export async function unreadCount(
  db: Database,
  userId: string,
  now = Date.now(),
): Promise<number | null> {
  const who = await reader(db, userId, now);
  if (!who) return null;
  const unread = db
    .select({ id: notification.id })
    .from(notification)
    .innerJoin(user, eq(user.id, notification.actorId))
    .where(and(shown(db, userId, who.teen, now), isNull(notification.readAt)))
    .limit(MOST_UNREAD)
    .as("unread");
  const [row] = await db.select({ n: count() }).from(unread);
  return row?.n ?? 0;
}

export async function notificationsOf(db: Database, userId: string, page = 1, now = Date.now()) {
  const who = await reader(db, userId, now);
  if (!who) return null;
  const rows = await db
    .select({
      id: notification.id,
      kind: notification.kind,
      shareId: notification.shareId,
      at: notification.createdAt,
      readAt: notification.readAt,
      username: user.username,
      profile: user.profile,
      badge: user.badge,
      team: team.name,
    })
    .from(notification)
    .innerJoin(user, eq(user.id, notification.actorId))
    .leftJoin(team, eq(team.id, notification.shareId))
    .where(shown(db, userId, who.teen, now))
    .orderBy(desc(notification.createdAt), notification.id)
    .limit(PAGE + 1)
    .offset((page - 1) * PAGE);
  return {
    more: rows.length > PAGE,
    items: rows.slice(0, PAGE).map(({ kind, at, readAt, username, profile, badge, ...rest }) => ({
      ...rest,
      kind: kind as NotificationKind,
      at: at.getTime(),
      read: !!readAt,
      username: username!,
      color: colorOf(profile),
      badge: readBadge(badge),
    })),
  };
}

/** One, or all up to a time, so one that arrives while they look stays unread. No limit: each row is written once. */
export async function markRead(
  db: Database,
  userId: string,
  which: { id: string } | { until: number },
  now = Date.now(),
) {
  await db
    .update(notification)
    .set({ readAt: new Date(now) })
    .where(
      and(
        eq(notification.userId, userId),
        isNull(notification.readAt),
        "id" in which
          ? eq(notification.id, which.id)
          : lte(notification.createdAt, new Date(which.until)),
      ),
    );
}

/** For Download My Data: when each one came and whether it was read, for the ones they can see. */
export async function notificationData(db: Database, userId: string, now = Date.now()) {
  const who = await reader(db, userId, now);
  if (!who) return [];
  const rows = await db
    .select({
      kind: notification.kind,
      from: user.username,
      project: notification.shareId,
      team: team.name,
      at: notification.createdAt,
      readAt: notification.readAt,
    })
    .from(notification)
    .innerJoin(user, eq(user.id, notification.actorId))
    .leftJoin(team, eq(team.id, notification.shareId))
    .where(shown(db, userId, who.teen, now))
    .orderBy(desc(notification.createdAt));
  return rows.map(({ kind, from, project, team: name, at, readAt }) => ({
    kind,
    from,
    ...(name ? { team: name } : project && { project }),
    at: at.toISOString(),
    read: !!readAt,
  }));
}

/** The names of shared projects by id, without the ones that aren't shared now. Null when the studio doesn't answer. */
export async function projectNames(
  ask: AskShared,
  ids: string[],
): Promise<Map<string, string> | null> {
  const projects = await ask([...new Set(ids.filter(Boolean))]);
  return projects && new Map(projects.map(({ id, name }) => [id, name]));
}

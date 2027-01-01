import { db } from "void/db";
import { edited } from "#lib/dashboard/format.ts";
import { notificationsOf, projectNames, unreadCount } from "./notifications.ts";
import { askShared } from "./sharedProjects.ts";

/** What the page and the header's popover show. Null for an account that has no notifications. */
export async function notificationList(userId: string, page = 1, most?: number) {
  const loaded = Date.now();
  const [found, unread] = await Promise.all([
    notificationsOf(db, userId, page),
    unreadCount(db, userId),
  ]);
  if (!found) return null;
  const items = found.items.slice(0, most);
  const names = await projectNames(
    askShared,
    items.filter((item) => item.team === null).map((item) => item.shareId),
  );
  return {
    page,
    loaded,
    unread: unread ?? 0,
    more: found.more,
    items: items.map(({ shareId, at, team, ...item }) => ({
      ...item,
      when: edited(at),
      team: team === null ? null : { id: shareId, name: team },
      project:
        shareId && team === null
          ? {
              name: names?.get(shareId) ?? null,
              // No link after it stops being shared, which the studio knows.
              id: !names || names.has(shareId) ? shareId : null,
            }
          : null,
    })),
  };
}

export type NotificationList = NonNullable<Awaited<ReturnType<typeof notificationList>>>;

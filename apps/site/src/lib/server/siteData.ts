import { appsOpen, auth } from "./auth.ts";
import { hasChildren } from "./children.ts";
import { isChild } from "./childAccounts.ts";
import { managedOf } from "./managed.ts";
import { newsItems } from "./news.ts";
import { inOrganization } from "./orgTeams.ts";
import { organizationsOpen } from "./organizations.ts";
import { db } from "void/db";
import { unreadCount } from "./notifications.ts";
import { markSeen } from "./presence.ts";
import { accessOf } from "./staffOnly.ts";
import { sessionOf } from "./session.ts";
import { addAccountPath } from "../account/addAccount.ts";
import { MOST_ACCOUNTS } from "./switching.ts";
import { markUsed } from "./unused.ts";

const switching = (request: Request) =>
  auth()
    .api.signedInAccounts({ headers: request.headers })
    .then(
      (found) => (found.may ? found : null),
      () => null,
    );

/** What every page has: the header renders signed in or out on the server, so it doesn't change after the page shows. */
export async function siteDataFor(request: Request) {
  const session = await sessionOf(request).catch(() => null);
  const user = session?.user;
  const accounts = user ? switching(request) : null;
  if (user) await Promise.allSettled([markSeen(db, user.id), markUsed(db, user.id)]);
  return {
    origin: new URL(request.url).origin,
    latestNews: await newsItems(db, 3).catch(() => []),
    organizationsOpen: organizationsOpen(user?.email),
    account: user
      ? {
          name: user.name,
          username: user.username ?? null,
          image: user.image ?? null,
          plan: (user as { plan?: string | null }).plan ?? null,
          organizations: organizationsOpen(user.email) && !isChild(user),
          apps: appsOpen() && !isChild(user),
          /** Null for an account that can't follow or like. */
          notifications: await unreadCount(db, user.id).catch(() => null),
          /** In an organization, whose teams they may be in. */
          member: await inOrganization(db, user.id).catch(() => false),
          /** The organization that made the account and manages it. */
          managedBy: await managedOf(db, user.id)
            .then((row) =>
              row?.origin === "organization" && !row.personalAt ? row.organizationName : null,
            )
            .catch(() => null),
          staff: (await accessOf(user).catch(() => null)) !== null,
          children: await hasChildren(user).catch(() => false),
          /** Null for someone who may not have more than one account signed in. */
          switching: await accounts?.then(
            (found) =>
              found && {
                others: found.others,
                /** Null when there are enough, and for a child, who can't sign in to another one. */
                add:
                  found.others.length < MOST_ACCOUNTS - 1 && !isChild(user)
                    ? addAccountPath(session!.session.createdAt)
                    : null,
              },
          ),
        }
      : null,
  };
}

import { outsideLinksFor } from "@sprocket/course";
import { createFileRoute } from "@tanstack/react-router";
import { db, eq } from "void/db";
import { user as users } from "../../db/schema.ts";
import { readAgeCookie } from "#lib/server/age.ts";
import { appsOpen, auth, authSecret, socialProviders } from "#lib/server/auth.ts";
import { readBadge } from "@sprocket/ui/lib/badges";
import { activeBan } from "#lib/server/bans.ts";
import { mayDo } from "#lib/server/staffOnly.ts";
import { mayCopyFrom } from "#lib/server/managed.ts";
import { organizationsOpen } from "#lib/server/organizations.ts";
import { planFor } from "#lib/server/plan.ts";
import { markSeen } from "#lib/server/presence.ts";
import { profileShown } from "#lib/server/profile.ts";
import { standingOf } from "#lib/server/standing.ts";
import { markUsed } from "#lib/server/unused.ts";

// Who is signed in and what they may do. The studio's server asks this with the request's cookie
// or bearer token instead of keeping accounts of its own (ADR 0034).
async function answer(request: Request): Promise<Response> {
  const session = await auth().api.getSession({ headers: request.headers });
  const user = session?.user;
  const age = (await readAgeCookie(authSecret(), request.headers.get("cookie"), Date.now()))
    ?.verdict;
  const account = user && (await planFor(user.id));
  const ban = user && (await activeBan((await auth().$context).adapter, user.id));
  const banned = ban?.kind === "account";
  const [mine] = user
    ? await db.select({ badge: users.badge }).from(users).where(eq(users.id, user.id))
    : [];
  // Using the studio counts as being online (ADR 0088).
  if (user && !banned) await Promise.allSettled([markSeen(db, user.id), markUsed(db, user.id)]);
  const sharingBlocked = account?.hidden
    ? "account"
    : ban
      ? "ban"
      : user && !user.emailVerified
        ? "email"
        : null;
  const profile = user ? await profileShown(user.id, !!account?.hidden) : null;
  return Response.json(
    {
      user:
        user && !banned
          ? {
              id: user.id,
              name: user.name,
              username: user.username ?? null,
              // A child's is only a placeholder.
              email: account?.child ? "" : user.email,
              image: user.image ?? null,
              badge: readBadge(mine?.badge),
              createdAt: new Date(user.createdAt).getTime(),
            }
          : null,
      // Only for downloading or deleting what they keep in the studio.
      ...(banned && {
        banned: { id: user!.id, email: user!.email, username: user!.username ?? null },
      }),
      session: session && !banned ? { id: session.session.id } : null,
      plan: banned ? null : (account?.plan.id ?? null),
      features: banned ? [] : (account?.features ?? []),
      providers: Object.keys(socialProviders()),
      age: age ?? null,
      child: !!account?.child,
      // A banned account keeps its own answer, though it has no `user` here.
      outsideLinks: outsideLinksFor(user),
      organizations: organizationsOpen(user?.email),
      // Whose teams have work of theirs that they may take a copy of (ADR 0109).
      copiesFrom: user && !banned ? await mayCopyFrom(db, user.id) : null,
      sharing: !sharingBlocked,
      sharingBlocked,
      sharingUntil: ban?.until?.getTime() ?? null,
      profile: !!profile?.shown && !banned,
      profileProjects: !!profile?.projects,
      comments: !!user && (await standingOf(user.id)).comments,
      apps: appsOpen() && !account?.hidden,
      // The studio's reports are the only thing this opens there.
      staff: !banned && (await mayDo(user, "reports")),
      previewsCourses: !banned && (await mayDo(user, "courses")),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export const Route = createFileRoute("/api/account")({
  server: { handlers: { GET: ({ request }) => answer(request) } },
});

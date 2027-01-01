import { Badge } from "@sprocket/ui/chrome/badge";
import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { pageHead } from "#lib/head.ts";
import { PersonActions } from "#lib/people/PersonActions.tsx";
import { PersonLabel } from "@sprocket/ui/chrome/person-label";
import { monthOf } from "#lib/profile/monthOf.ts";
import { RANK } from "#lib/profile/rank.ts";
import { ProfilePicture } from "#lib/profile/ProfilePicture.tsx";
import { ProfileProjects } from "#lib/profile/ProfileProjects.tsx";
import { getRequest, goTo, keepPrivate } from "#lib/server/page.ts";
import { hasReported } from "#lib/server/profileReports.ts";
import { sessionOf } from "#lib/server/session.ts";
import { listedWithPins } from "#lib/server/pins.ts";
import { listedProjects } from "#lib/server/studio.ts";
import { viewProfile } from "#lib/server/viewProfile.ts";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";
import { Details } from "#lib/ui/Details.tsx";

const load = createServerFn()
  .validator((typed: unknown) => String(typed))
  .handler(async ({ data: typed }) => {
    const session = await sessionOf(getRequest()).catch(() => null);
    const seen = await viewProfile(typed, session?.user.id ?? null);
    if (!seen) throw notFound({ data: "There's no profile here." });
    const { found, mine, counts, relation } = seen;
    const { username } = found;
    // One address for each profile, with the capitals its owner picked.
    if (username !== typed) goTo(`/@${encodeURIComponent(username)}`, 302);
    keepPrivate();
    const { name, color, badge, bio, visible, joined } = found;
    const projects =
      found.hidden || !found.projects ? [] : await listedWithPins(db, listedProjects, found.userId);
    return {
      mine,
      signedIn: !!session,
      counts,
      relation,
      reported: !!session && !!relation && (await hasReported(db, session.user.id, found.userId)),
      projects,
      profile: {
        username,
        name,
        color,
        badge,
        bio,
        visible,
        showsProjects: found.projects,
        joined: joined.toISOString(),
      },
    };
  });

export const Route = createFileRoute("/_site/@{$username}")({
  loader: ({ params }) => load({ data: params.username }),
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    const { meta } = pageHead(
      loaderData.profile.name
        ? `${loaderData.profile.name} (@${loaderData.profile.username})`
        : `@${loaderData.profile.username}`,
    );
    return { meta: [...meta, { name: "robots", content: "noindex" }] };
  },
  component: Profile,
});

function Profile() {
  const { mine, signedIn, counts, relation, reported, projects, profile } = Route.useLoaderData();
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-6 pt-10 pb-24">
      <div className="flex flex-wrap items-center gap-5">
        <ProfilePicture
          username={profile.username}
          color={profile.color}
          online={relation?.online}
          dotClassName="group-data-[size=default]/avatar:size-5 ring-4"
        />
        <div className="grid min-w-0 flex-1 gap-1">
          <h1 className="flex flex-wrap items-center gap-3 font-heading text-3xl font-semibold tracking-tight wrap-anywhere">
            <PersonLabel badge={profile.badge}>{profile.name ?? profile.username}</PersonLabel>
            {!profile.visible && <Badge variant="secondary">Only you can see this</Badge>}
            {relation?.blocked ? (
              <Badge variant="secondary">Blocked</Badge>
            ) : relation?.friends ? (
              <Badge variant="secondary">Friends</Badge>
            ) : (
              relation?.followsYou && <Badge variant="secondary">Follows you</Badge>
            )}
          </h1>
          <Details className="text-sm text-muted-fg">
            {profile.name && <span>@{profile.username}</span>}
            <span>{RANK}</span>
            <span>Joined {monthOf(profile.joined)}</span>
          </Details>
          {counts && (
            <p className="flex gap-4 text-sm text-muted-fg">
              <Link
                to="/@{$username}/$list"
                params={{ username: profile.username, list: "followers" }}
                className="hover:text-fg"
              >
                <span className="font-medium text-fg tabular-nums">{counts.followers}</span>{" "}
                {counts.followers === 1 ? "follower" : "followers"}
              </Link>
              <Link
                to="/@{$username}/$list"
                params={{ username: profile.username, list: "following" }}
                className="hover:text-fg"
              >
                <span className="font-medium text-fg tabular-nums">{counts.following}</span>{" "}
                following
              </Link>
            </p>
          )}
        </div>
        {mine ? (
          <ButtonLink to="/dashboard/account" hash="profile" variant="outline">
            Edit Profile
          </ButtonLink>
        ) : (
          <PersonActions
            username={profile.username}
            relation={relation}
            reported={reported}
            signedIn={signedIn}
          />
        )}
      </div>
      {profile.bio && <p className="mt-6 max-w-[65ch] wrap-anywhere">{profile.bio}</p>}
      <ProfileProjects projects={projects} mine={mine} shows={profile.showsProjects} />
    </main>
  );
}

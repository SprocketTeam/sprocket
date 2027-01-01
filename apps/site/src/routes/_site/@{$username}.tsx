import { Badge } from "@sprocket/ui/chrome/badge";
import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { pageHead } from "#lib/head.ts";
import { PersonActions } from "#lib/people/PersonActions.tsx";
import { PersonBadge } from "@sprocket/ui/chrome/person-badge";
import { monthOf } from "#lib/profile/monthOf.ts";
import { RANK } from "#lib/profile/rank.ts";
import { ProfilePicture } from "#lib/profile/ProfilePicture.tsx";
import { getRequest, goTo, keepPrivate } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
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
    const projects = found.hidden || !found.projects ? [] : await listedProjects(found.userId);
    return {
      mine,
      signedIn: !!session,
      counts,
      relation,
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
  const { mine, signedIn, counts, relation, projects, profile } = Route.useLoaderData();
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
            <span className="inline-flex items-center gap-1.5">
              {profile.name ?? profile.username}
              <PersonBadge badge={profile.badge} className="size-5" />
            </span>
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
          <PersonActions username={profile.username} relation={relation} signedIn={signedIn} />
        )}
      </div>
      {profile.bio && <p className="mt-6 max-w-[65ch] wrap-anywhere">{profile.bio}</p>}
      {(mine || projects === null || projects.length > 0) && (
        <section className="mt-10" aria-labelledby="projects">
          <h2 id="projects" className="font-heading text-xl font-semibold tracking-tight">
            Projects
          </h2>
          {projects === null ? (
            <p className="mt-3 text-sm text-muted-fg">
              Couldn't load projects. Try again in a while.
            </p>
          ) : projects.length ? (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {projects.map((project) => (
                <li key={project.id}>
                  <Link
                    to="/projects/$number"
                    params={{ number: String(project.number) }}
                    className="grid h-full content-between gap-3 rounded-xl bg-card p-4 outline-offset-2 hover:bg-accent focus-visible:outline-2"
                  >
                    <span className="font-heading font-medium wrap-anywhere">{project.name}</span>
                    <span className="text-sm text-muted-fg">
                      Updated {monthOf(project.updatedAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted-fg">
              {profile.showsProjects ? (
                "To add a project, make it public in its Share dialog in Sprocket Studio."
              ) : (
                <>
                  Your profile doesn't show projects.{" "}
                  <Link to="/dashboard/account" hash="profile" className="link">
                    Change it in Account
                  </Link>
                </>
              )}
            </p>
          )}
        </section>
      )}
    </main>
  );
}

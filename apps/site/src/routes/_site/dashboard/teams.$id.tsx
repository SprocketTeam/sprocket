import { createFileRoute, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { edited } from "#lib/dashboard/format.ts";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { PageError } from "#lib/pageError.ts";
import { OrgTeamPeople, OrgTeamSettings } from "#lib/organizations/OrgTeam.tsx";
import { organizationsOpen } from "#lib/server/organizations.ts";
import { orgTeamPage } from "#lib/server/orgTeams.ts";
import { getRequest, keepPrivate, signInFirst } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { teamPage } from "#lib/server/teams.ts";
import { teamSize } from "#lib/server/teamsStudio.ts";
import { teamProjects, teamStorage } from "#lib/server/usage.ts";
import { TeamStorage } from "#lib/teams/TeamStorage.tsx";
import { TeamPeople } from "#lib/teams/TeamPeople.tsx";
import { TeamProjects } from "#lib/teams/TeamProjects.tsx";
import { TeamOffer, TeamSettings } from "#lib/teams/TeamSettings.tsx";

const load = createServerFn()
  .validator((data: { id: string; path: string }) => ({
    id: String(data.id),
    path: String(data.path),
  }))
  .handler(async ({ data: { id, path } }) => {
    const request = getRequest();
    const session = await sessionOf(request);
    if (!session) return signInFirst(path);
    keepPrivate();
    const listOf = async () => {
      const projects = (await teamProjects(request))?.find((t) => t.id === id)?.projects;
      return (
        projects?.map((project) => ({ ...project, edited: edited(project.updatedAt) })) ?? null
      );
    };
    const theirs = organizationsOpen(session.user.email)
      ? await orgTeamPage(db, session.user.id, id).catch((error: unknown) => {
          if (error instanceof PageError && error.status === 404) return null;
          throw error;
        })
      : null;
    if (theirs) {
      const [projects, storage] = theirs.joined
        ? await Promise.all([listOf(), teamStorage(request, id)])
        : [null, null];
      return { kind: "organization" as const, team: theirs, projects, storage };
    }
    const team = await teamPage(db, session.user.id, id).catch((error: unknown) => {
      if (error instanceof PageError && error.status === 404) throw notFound();
      throw error;
    });
    const [projects, bytes, storage] = await Promise.all([
      listOf(),
      team.offered ? teamSize(id) : null,
      teamStorage(request, id),
    ]);
    return { kind: "own" as const, team, bytes, projects, storage };
  });

export const Route = createFileRoute("/_site/dashboard/teams/$id")({
  loader: ({ params, location }) => load({ data: { id: params.id, path: location.href } }),
  // Someone who left mustn't see it when they come back.
  gcTime: 0,
  head: ({ loaderData }) => (loaderData ? pageHead(loaderData.team.name) : {}),
  component: Team,
});

function Team() {
  const data = Route.useLoaderData();
  if (data.kind === "organization") {
    const { team, projects, storage } = data;
    return (
      <Page narrow title={team.name} description={team.organization}>
        {team.joined ? (
          <TeamProjects teamId={team.id} most={null} projects={projects} organization />
        ) : (
          <p className="text-sm text-muted-fg">Only people in the team can open its projects.</p>
        )}
        {storage && (
          <TeamStorage key={storage.reserve} teamId={team.id} storage={storage} owns={false} />
        )}
        <OrgTeamPeople team={team} />
        <OrgTeamSettings key={`${team.id}:${team.name}`} team={team} />
      </Page>
    );
  }
  const { team, projects, bytes, storage } = data;
  return (
    <Page narrow title={team.name}>
      {team.offered && <TeamOffer team={team} bytes={bytes} />}
      <TeamProjects teamId={team.id} most={team.mostProjects} projects={projects} />
      {storage && (
        <TeamStorage key={storage.reserve} teamId={team.id} storage={storage} owns={team.mine} />
      )}
      <TeamPeople team={team} />
      {/* A new name or another team starts the form again. */}
      <TeamSettings key={`${team.id}:${team.name}`} team={team} />
    </Page>
  );
}

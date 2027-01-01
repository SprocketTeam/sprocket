import { RiAddLine } from "@remixicon/react";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { db } from "void/db";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { OrgTeams } from "#lib/organizations/OrgTeams.tsx";
import { mayMeet } from "#lib/server/follows.ts";
import { organizationsOpen } from "#lib/server/organizations.ts";
import { orgTeamsWith } from "#lib/server/orgTeams.ts";
import { getRequest, keepPrivate, signInFirst } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { invitesOf, teamsWith } from "#lib/server/teams.ts";
import { CreateTeam } from "#lib/teams/CreateTeam.tsx";
import { OrganizationsBanner } from "#lib/teams/OrganizationsBanner.tsx";
import { TeamInvitations } from "#lib/teams/TeamInvitations.tsx";
import { EmptyCard } from "#lib/ui/EmptyCard.tsx";

const load = createServerFn()
  .validator((path: string) => String(path))
  .handler(async ({ data: path }) => {
    const session = await sessionOf(getRequest());
    if (!session) return signInFirst(path);
    keepPrivate();
    const { id } = session.user;
    const open = organizationsOpen(session.user.email);
    const [allowed, teams, invites, organizations] = await Promise.all([
      mayMeet(db, id),
      teamsWith(db, id),
      invitesOf(db, id),
      open ? orgTeamsWith(db, id) : [],
    ]);
    return {
      allowed,
      teams,
      invites,
      organizations,
      offerOrganizations: open && allowed && !organizations.length,
    };
  });

export const Route = createFileRoute("/_site/dashboard/teams/")({
  loader: ({ location }) => load({ data: location.href }),
  // A new one would be missing from the list kept for coming back.
  gcTime: 0,
  head: () => pageHead("Teams"),
  component: Teams,
});

function Teams() {
  const { allowed, teams, invites, organizations, offerOrganizations } = Route.useLoaderData();
  const [creating, setCreating] = useState(false);
  return (
    <Page
      narrow
      title="Teams"
      actions={
        allowed &&
        !creating && (
          <Button size="lg" onClick={() => setCreating(true)}>
            <RiAddLine />
            Create Team
          </Button>
        )
      }
    >
      {offerOrganizations && <OrganizationsBanner />}
      {creating && <CreateTeam onClose={() => setCreating(false)} />}
      <TeamInvitations invites={invites} />
      {organizations.map((org) => (
        <OrgTeams key={org.id} org={org} />
      ))}
      {/* A member's organization is the only place for their teams. */}
      {organizations.length > 0 && (teams.length > 0 || allowed) && (
        <h2 className="-mb-7 font-heading text-lg font-medium">Your teams</h2>
      )}
      {teams.length ? (
        <ul className="divide-y overflow-hidden rounded-xl bg-card">
          {teams.map((team) => (
            <li key={team.id}>
              <Link
                to="/dashboard/teams/$id"
                params={{ id: team.id }}
                className="motion-hover flex items-center justify-between gap-4 px-4 py-3 text-sm hover:bg-accent"
              >
                <span className="grid min-w-0">
                  <span className="truncate font-medium">{team.name}</span>
                  <span className="text-muted-fg">
                    {team.people === 1 ? "1 person" : `${team.people} people`}
                  </span>
                </span>
                {team.offered ? (
                  <Badge>Wants you as owner</Badge>
                ) : (
                  team.mine && <Badge variant="outline">Owner</Badge>
                )}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        !creating &&
        !invites.length &&
        (allowed || !organizations.length) && (
          <EmptyCard
            title={allowed ? "No teams" : "This account can't use teams"}
            description={
              allowed
                ? "Everyone in a team can open and change its projects."
                : "Teams show your username to other people, and nobody else can see this account."
            }
          />
        )
      )}
    </Page>
  );
}

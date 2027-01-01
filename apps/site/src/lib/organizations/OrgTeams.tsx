import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Input } from "@sprocket/ui/chrome/input";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Section } from "#lib/account/Section.tsx";
import type { orgTeamsWith } from "#lib/server/orgTeams.ts";
import { MAX_TEAM_NAME, teamNameProblem } from "#lib/teams/rules.ts";
import { useChange } from "#lib/teams/useChange.ts";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { changeOrgTeam, newMemberTeam } from "./actions.ts";
import { CreateGroups } from "./CreateGroups.tsx";

type Org = Awaited<ReturnType<typeof orgTeamsWith>>[number];

const peopleIn = (n: number) => (n === 1 ? "1 person" : `${n} people`);

/** The teams of one organization, on the Teams page. */
export function OrgTeams({ org }: { org: Org }) {
  const [creating, setCreating] = useState(false);
  const { change, busy, problem } = useChange();
  const answer = (teamId: string, what: "join" | "decline") =>
    void change(() => changeOrgTeam({ data: { teamId, do: what } }));
  return (
    <Section
      title={org.name}
      actions={
        org.creates &&
        !creating && (
          <Button variant="secondary" onClick={() => setCreating(true)}>
            {org.teaches ? "Create Teams" : "Create Team"}
          </Button>
        )
      }
    >
      {creating &&
        (org.teaches ? (
          <CreateGroups organizationId={org.id} onClose={() => setCreating(false)} />
        ) : (
          <CreateOwn organizationId={org.id} onClose={() => setCreating(false)} />
        ))}
      <FieldError className="text-sm">{problem}</FieldError>
      {org.teams.length ? (
        <ul className="divide-y overflow-hidden rounded-xl bg-card">
          {org.teams.map((team) =>
            team.invited ? (
              <li key={team.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1 truncate font-medium">{team.name}</span>
                <Button
                  size="lg"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => answer(team.id, "decline")}
                >
                  Decline
                </Button>
                <Button size="lg" disabled={busy} onClick={() => answer(team.id, "join")}>
                  Join
                </Button>
              </li>
            ) : (
              <li key={team.id}>
                <Link
                  to="/dashboard/teams/$id"
                  params={{ id: team.id }}
                  className="motion-hover flex items-center justify-between gap-4 px-4 py-3 text-sm hover:bg-accent"
                >
                  <span className="grid min-w-0">
                    <span className="truncate font-medium">{team.name}</span>
                    <span className="text-muted-fg">{peopleIn(team.people)}</span>
                  </span>
                  {!team.joined && <Badge variant="outline">Not in it</Badge>}
                </Link>
              </li>
            ),
          )}
        </ul>
      ) : (
        !creating && <p className="text-sm text-muted-fg">No teams</p>
      )}
    </Section>
  );
}

function CreateOwn({ organizationId, onClose }: { organizationId: string; onClose: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const { change, busy, problem, setProblem } = useChange();
  async function create() {
    const wrong = teamNameProblem(name);
    if (wrong) return setProblem(wrong);
    await change(async () => {
      const { id } = await newMemberTeam({ data: { organizationId, name } });
      await navigate({ to: "/dashboard/teams/$id", params: { id } });
    });
  }
  return (
    <form
      className="grid gap-4 rounded-xl bg-card p-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void create();
      }}
    >
      <LabeledField
        label="Name"
        htmlFor="org-team-name"
        description="You can invite people in the organization. Its admins see the team."
      >
        <Input
          id="org-team-name"
          autoFocus
          autoComplete="off"
          maxLength={MAX_TEAM_NAME}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </LabeledField>
      <FieldError className="text-sm">{problem}</FieldError>
      <div className="flex gap-2">
        <Button type="submit" size="lg" disabled={busy}>
          Create Team
        </Button>
        <Button size="lg" variant="ghost" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

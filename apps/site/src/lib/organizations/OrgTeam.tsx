import { TRASH_DAYS } from "@sprocket/course";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Input } from "@sprocket/ui/chrome/input";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { errorOf } from "#lib/account/client.ts";
import { Section } from "#lib/account/Section.tsx";
import { tidyUsername, usernameProblem } from "#lib/account/username.ts";
import { PersonLabel } from "@sprocket/ui/chrome/person-label";
import { UsernameField } from "#lib/people/UsernameField.tsx";
import { ProfilePicture } from "#lib/profile/ProfilePicture.tsx";
import type { OrgTeamPage } from "#lib/server/orgTeams.ts";
import { MAX_TEAM_NAME, teamNameProblem } from "#lib/teams/rules.ts";
import { useChange } from "#lib/teams/useChange.ts";
import { changeOrgTeam, loadRoster } from "./actions.ts";
import { PickPeople, type Pickable } from "./PickPeople.tsx";

export function OrgTeamPeople({ team }: { team: OrgTeamPage }) {
  const { change, busy, problem } = useChange();
  return (
    <Section
      title="People"
      description={`Only people in ${team.organization} can be here. Its admins see who is in each team.`}
    >
      <FieldError className="text-sm">{problem}</FieldError>
      <ul className="divide-y rounded-xl bg-card">
        {team.people.map((person, index) => {
          const name = person.username ?? "Unavailable account";
          return (
            <li
              key={person.id ?? person.username ?? index}
              className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm"
            >
              <ProfilePicture username={name} color={person.color} className="size-8 text-sm" />
              <div className="grid min-w-0 flex-1">
                <PersonLabel
                  badge={person.badge}
                  after={
                    (person.me || person.invited) && (
                      <span className="text-muted-fg">{person.me ? "(you)" : "(invited)"}</span>
                    )
                  }
                >
                  <span className="font-medium">{name}</span>
                </PersonLabel>
                {person.email && <span className="truncate text-muted-fg">{person.email}</span>}
              </div>
              {person.teaches && <Badge variant="outline">Instructor</Badge>}
              {team.manage && person.id && !person.me && (team.teaches || !person.teaches) && (
                <Button
                  variant="ghost"
                  disabled={busy}
                  confirm={{
                    title: `Remove ${name}?`,
                    description:
                      "They can't open the team's projects anymore. Projects they added stay in the team.",
                    action: "Remove",
                  }}
                  onClick={() =>
                    void change(() =>
                      changeOrgTeam({
                        data: { teamId: team.id, do: "remove", userId: person.id! },
                      }),
                    )
                  }
                >
                  Remove…
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {team.manage && (team.teaches ? <Add team={team} /> : <Invite teamId={team.id} />)}
    </Section>
  );
}

function Add({ team }: { team: OrgTeamPage }) {
  const { change, busy, problem, setProblem } = useChange();
  const [people, setPeople] = useState<Pickable[]>();
  const [picked, setPicked] = useState<string[]>([]);
  const there = team.people.filter((person) => !person.invited).map((person) => person.id);
  async function open() {
    try {
      setPeople((await loadRoster({ data: team.organizationId })).people);
    } catch (error) {
      setProblem(errorOf(error, "Couldn't load the people."));
    }
  }
  const close = () => {
    setPeople(undefined);
    setPicked([]);
  };
  return (
    <div className="grid gap-3">
      {people && (
        <PickPeople
          people={people.filter(({ id }) => !there.includes(id))}
          picked={picked}
          onPick={setPicked}
        />
      )}
      <FieldError className="text-sm">{problem}</FieldError>
      <div className="flex gap-2">
        {people ? (
          <>
            <Button
              size="lg"
              disabled={busy}
              disabledWhy={!picked.length ? "Pick someone first" : undefined}
              onClick={() =>
                void change(() =>
                  changeOrgTeam({ data: { teamId: team.id, do: "add", ids: picked } }),
                ).then((done) => done && close())
              }
            >
              {picked.length > 1 ? `Add ${picked.length} People` : "Add"}
            </Button>
            <Button size="lg" variant="ghost" disabled={busy} onClick={close}>
              Cancel
            </Button>
          </>
        ) : (
          <Button size="lg" variant="secondary" onClick={() => void open()}>
            Add People
          </Button>
        )}
        {!team.joined && !people && (
          <Button size="lg" variant="ghost" disabled={busy} onClick={() => void join()}>
            Join This Team
          </Button>
        )}
      </div>
    </div>
  );

  function join() {
    return change(() => changeOrgTeam({ data: { teamId: team.id, do: "add", ids: [team.me] } }));
  }
}

function Invite({ teamId }: { teamId: string }) {
  const [typed, setTyped] = useState("");
  const { change, busy, problem, setProblem } = useChange();
  async function send() {
    const wrong = usernameProblem(typed);
    if (wrong) return setProblem(wrong);
    const username = tidyUsername(typed);
    if (await change(() => changeOrgTeam({ data: { teamId, do: "invite", username } })))
      setTyped("");
  }
  return (
    <form
      className="grid gap-2"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <div className="flex gap-2">
        <UsernameField
          scope={{ for: "organization-team", id: teamId }}
          value={typed}
          onChange={setTyped}
        />
        <Button type="submit" size="lg" variant="secondary" disabled={busy}>
          Invite
        </Button>
      </div>
      <FieldError className="text-sm">{problem}</FieldError>
    </form>
  );
}

export function OrgTeamSettings({ team }: { team: OrgTeamPage }) {
  const navigate = useNavigate();
  const [name, setName] = useState(team.name);
  const { change, busy, problem, setProblem } = useChange();
  if (!team.manage && !team.leaves) return null;
  async function rename() {
    const wrong = teamNameProblem(name);
    if (wrong) return setProblem(wrong);
    await change(() => changeOrgTeam({ data: { teamId: team.id, do: "rename", name } }));
  }
  const end = (what: "leave" | "delete") =>
    void change(async () => {
      await changeOrgTeam({ data: { teamId: team.id, do: what } });
      await navigate({ to: "/dashboard/teams" });
    });
  return (
    <Section title="Settings">
      {team.manage && (
        <form
          className="flex gap-2"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void rename();
          }}
        >
          <Input
            aria-label="Name"
            autoComplete="off"
            maxLength={MAX_TEAM_NAME}
            className="h-8 text-sm"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Button
            type="submit"
            size="lg"
            variant="secondary"
            disabled={busy}
            disabledWhy={name.trim() === team.name ? "The name didn't change" : undefined}
          >
            Rename
          </Button>
        </form>
      )}
      <FieldError className="text-sm">{problem}</FieldError>
      <div className="flex flex-wrap gap-2">
        {team.leaves && (
          <Button
            size="lg"
            variant="outline"
            disabled={busy}
            confirm={{
              title: `Leave ${team.name}?`,
              description:
                "You can't open its projects anymore. Projects you added stay in the team, so move out the ones you want to keep first.",
              action: "Leave",
            }}
            onClick={() => end("leave")}
          >
            Leave Team…
          </Button>
        )}
        {team.manage && (
          <Button
            size="lg"
            variant="destructive"
            disabled={busy}
            confirm={{
              title: `Delete ${team.name}?`,
              description: `Its projects go to your trash for ${TRASH_DAYS} days, where you can restore them as your own. Nobody else in the team can open them anymore.`,
              action: "Delete Team",
            }}
            onClick={() => end("delete")}
          >
            Delete Team…
          </Button>
        )}
      </div>
    </Section>
  );
}

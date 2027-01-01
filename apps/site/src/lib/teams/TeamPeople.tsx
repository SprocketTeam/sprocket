import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { useState } from "react";
import { Section } from "#lib/account/Section.tsx";
import { tidyUsername, usernameProblem } from "#lib/account/username.ts";
import { PersonBadge } from "@sprocket/ui/chrome/person-badge";
import { PersonLink } from "#lib/people/PersonLink.tsx";
import { UsernameField } from "#lib/people/UsernameField.tsx";
import { ProfilePicture } from "#lib/profile/ProfilePicture.tsx";
import type { TeamPage } from "#lib/server/teams.ts";
import { changeTeam } from "./actions.ts";
import { ownerQuestion } from "./ownerQuestion.ts";
import { useChange } from "./useChange.ts";

/** Someone banned, or in a school's organization now, has no name for other people. */
const NO_NAME = "Unavailable account";

export function TeamPeople({ team }: { team: TeamPage }) {
  const { change, busy, problem } = useChange();
  const { people, most, mine } = team;
  const act = (what: "remove" | "offer" | "cancel-invite", userId: string) =>
    void change(() => changeTeam({ data: { teamId: team.id, do: what, userId } }));
  return (
    <Section title="People" description={most === null ? undefined : `${people.length} of ${most}`}>
      <FieldError className="text-sm">{problem}</FieldError>
      <ul className="divide-y rounded-xl bg-card">
        {people.map((person, index) => {
          const name = person.username ?? NO_NAME;
          return (
            <li
              key={person.id ?? person.username ?? index}
              className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm"
            >
              {person.username && person.profile ? (
                <PersonLink username={person.username} picture>
                  <ProfilePicture username={name} color={person.color} className="size-8 text-sm" />
                </PersonLink>
              ) : (
                <ProfilePicture username={name} color={person.color} className="size-8 text-sm" />
              )}
              <span className="flex min-w-0 flex-1 items-center gap-1">
                <span className="truncate">
                  {person.username && person.profile ? (
                    <PersonLink username={person.username} />
                  ) : (
                    <span className={person.username ? "font-medium" : "text-muted-fg"}>
                      {name}
                    </span>
                  )}
                  {person.me && <span className="text-muted-fg"> (you)</span>}
                </span>
                <PersonBadge badge={person.badge} />
              </span>
              {person.owner && <Badge variant="outline">Owner</Badge>}
              {person.asked && <Badge variant="secondary">Asked to take over</Badge>}
              {mine && person.id && !person.owner && (
                <>
                  {person.username && !person.asked && (
                    <Button
                      variant="ghost"
                      disabled={busy}
                      confirm={ownerQuestion(name)}
                      onClick={() => act("offer", person.id!)}
                    >
                      Make Owner…
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    disabled={busy}
                    confirm={{
                      title: `Remove ${name}?`,
                      description:
                        "They can't open the team's projects anymore, and the links they shared to them stop working. Projects they added stay in the team. Copies on their devices stay too.",
                      action: "Remove",
                    }}
                    onClick={() => act("remove", person.id!)}
                  >
                    Remove…
                  </Button>
                </>
              )}
            </li>
          );
        })}
        {team.invites.map(({ id, username }) => (
          <li key={id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <span className="min-w-0 flex-1 truncate text-muted-fg">
              {username ?? NO_NAME} (invited)
            </span>
            <Button variant="ghost" disabled={busy} onClick={() => act("cancel-invite", id)}>
              Cancel Invitation
            </Button>
          </li>
        ))}
      </ul>
      {mine && <Invite teamId={team.id} />}
    </Section>
  );
}

function Invite({ teamId }: { teamId: string }) {
  const [typed, setTyped] = useState("");
  const { change, busy, problem, setProblem } = useChange();
  async function send() {
    const wrong = usernameProblem(typed);
    if (wrong) return setProblem(wrong);
    const username = tidyUsername(typed);
    if (await change(() => changeTeam({ data: { teamId, do: "invite", username } }))) setTyped("");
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
        <UsernameField scope={{ for: "team", id: teamId }} value={typed} onChange={setTyped} />
        <Button type="submit" size="lg" variant="secondary" disabled={busy}>
          Invite
        </Button>
      </div>
      <FieldError className="text-sm">{problem}</FieldError>
    </form>
  );
}

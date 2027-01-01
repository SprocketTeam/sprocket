import { TRASH_DAYS } from "@sprocket/course";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Input } from "@sprocket/ui/chrome/input";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Section } from "#lib/account/Section.tsx";
import { size } from "#lib/dashboard/format.ts";
import { UsernameField } from "#lib/people/UsernameField.tsx";
import { tidyUsername } from "#lib/account/username.ts";
import type { TeamPage } from "#lib/server/teams.ts";
import { changeTeam } from "./actions.ts";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { ownerQuestion } from "./ownerQuestion.ts";
import { MAX_TEAM_NAME, teamNameProblem } from "./rules.ts";
import { useChange } from "./useChange.ts";

/** The owner asked this person to take the team over. */
export function TeamOffer({ team, bytes }: { team: TeamPage; bytes: number | null }) {
  const { change, busy, problem } = useChange();
  const answer = (what: "take" | "refuse") =>
    void change(() => changeTeam({ data: { teamId: team.id, do: what } }));
  const from = team.people.find((person) => person.owner)?.username ?? "The owner";
  return (
    <section
      aria-labelledby="team-offer"
      className="grid gap-3 rounded-xl border bg-card p-4 text-sm"
    >
      <div className="grid gap-1">
        <h2 id="team-offer" className="font-medium">
          {from} wants you to own this team
        </h2>
        <p className="text-muted-fg">
          {bytes === null
            ? "Its projects will use your storage in Sprocket Cloud."
            : `Its projects will use ${size(bytes)} of your storage in Sprocket Cloud.`}{" "}
          {from} stays in the team.
        </p>
      </div>
      <FieldError className="text-sm">{problem}</FieldError>
      <div className="flex gap-2">
        <Button size="lg" disabled={busy} onClick={() => answer("take")}>
          Accept
        </Button>
        <Button size="lg" variant="ghost" disabled={busy} onClick={() => answer("refuse")}>
          Decline
        </Button>
      </div>
    </section>
  );
}

export function TeamSettings({ team }: { team: TeamPage }) {
  return team.mine ? <OwnerSettings team={team} /> : <Leave team={team} />;
}

function OwnerSettings({ team }: { team: TeamPage }) {
  const navigate = useNavigate();
  const [name, setName] = useState(team.name);
  const [heir, setHeir] = useState("");
  const { change, busy, problem, setProblem } = useChange();
  const asked = team.people.find((person) => person.asked);
  async function rename() {
    const wrong = teamNameProblem(name);
    if (wrong) return setProblem(wrong);
    await change(() => changeTeam({ data: { teamId: team.id, do: "rename", name } }));
  }
  return (
    <Section title="Settings">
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
      {!asked && team.people.length > 1 && (
        <div className="flex items-end gap-2">
          <LabeledField label="New owner" htmlFor="team-heir">
            <UsernameField
              id="team-heir"
              scope={{ for: "team-owner", id: team.id }}
              value={heir}
              onChange={setHeir}
            />
          </LabeledField>
          <Button
            size="lg"
            variant="secondary"
            disabled={busy}
            disabledWhy={!tidyUsername(heir) ? "Enter a username first" : undefined}
            confirm={ownerQuestion(tidyUsername(heir))}
            onClick={() =>
              void change(() =>
                changeTeam({
                  data: { teamId: team.id, do: "offer-to", username: tidyUsername(heir) },
                }),
              ).then((done) => done && setHeir(""))
            }
          >
            Make Owner…
          </Button>
        </div>
      )}
      <FieldError className="text-sm">{problem}</FieldError>
      <div className="flex flex-wrap gap-2">
        {asked && (
          <Button
            size="lg"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void change(() => changeTeam({ data: { teamId: team.id, do: "take-back" } }))
            }
          >
            Stop Asking {asked.username ?? "for a New Owner"}
          </Button>
        )}
        <Button
          size="lg"
          variant="destructive"
          disabled={busy}
          confirm={{
            title: `Delete ${team.name}?`,
            description: `Its projects go to your trash for ${TRASH_DAYS} days, where you can restore them as your own. Nobody else in the team can open them anymore, and links to them stop working.`,
            action: "Delete Team",
          }}
          onClick={() =>
            void change(async () => {
              await changeTeam({ data: { teamId: team.id, do: "delete" } });
              await navigate({ to: "/dashboard/teams" });
            })
          }
        >
          Delete Team…
        </Button>
      </div>
    </Section>
  );
}

function Leave({ team }: { team: TeamPage }) {
  const navigate = useNavigate();
  const { change, busy, problem } = useChange();
  return (
    <div className="flex items-center gap-3">
      <Button
        size="lg"
        variant="destructive"
        disabled={busy}
        confirm={{
          title: `Leave ${team.name}?`,
          description:
            "You can't open its projects anymore, and the links you shared to them stop working. Projects you added stay in the team, so move out the ones you want to keep first.",
          action: "Leave",
        }}
        onClick={() =>
          void change(async () => {
            await changeTeam({ data: { teamId: team.id, do: "leave" } });
            await navigate({ to: "/dashboard/teams" });
          })
        }
      >
        Leave Team…
      </Button>
      <FieldError className="text-sm">{problem}</FieldError>
    </div>
  );
}

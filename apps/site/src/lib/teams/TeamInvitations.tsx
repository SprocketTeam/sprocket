import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { Section } from "#lib/account/Section.tsx";
import { Details } from "#lib/ui/Details.tsx";
import { changeTeam } from "./actions.ts";
import { useChange } from "./useChange.ts";

const peopleIn = (n: number) => (n === 1 ? "1 person" : `${n} people`);

/** Invitations that wait for this person's answer. */
export function TeamInvitations({
  invites,
}: {
  invites: { id: string; name: string; from: string; people: number }[];
}) {
  const { change, busy, problem } = useChange();
  if (!invites.length) return null;
  const answer = (teamId: string, what: "join" | "decline") =>
    void change(() => changeTeam({ data: { teamId, do: what } }));
  return (
    <Section
      title="Invitations"
      description="People in a team see each other's usernames, and can open and change all of its projects."
    >
      <FieldError className="text-sm">{problem}</FieldError>
      <ul className="divide-y rounded-xl bg-card">
        {invites.map(({ id, name, from, people }) => (
          <li key={id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
            <div className="grid min-w-0 flex-1">
              <span className="truncate font-medium">{name}</span>
              <Details className="text-muted-fg">
                <span>From {from}</span>
                <span>{peopleIn(people)}</span>
              </Details>
            </div>
            <Button size="lg" variant="ghost" disabled={busy} onClick={() => answer(id, "decline")}>
              Decline
            </Button>
            <Button size="lg" disabled={busy} onClick={() => answer(id, "join")}>
              Join
            </Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

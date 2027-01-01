import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Input } from "@sprocket/ui/chrome/input";
import { useEffect, useState } from "react";
import { errorOf } from "#lib/account/client.ts";
import { MAX_TEAM_NAME, teamNameProblem } from "#lib/teams/rules.ts";
import { useChange } from "#lib/teams/useChange.ts";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { loadRoster, newGroups } from "./actions.ts";
import { MOST_GROUPS } from "./managed.ts";
import { PickPeople, type Pickable } from "./PickPeople.tsx";
import { shuffled, split } from "./split.ts";

/** For instructors and admins: one team, or people split over several at once. */
export function CreateGroups({
  organizationId,
  onClose,
}: {
  organizationId: string;
  onClose: () => void;
}) {
  const { change, busy, problem, setProblem } = useChange();
  const [people, setPeople] = useState<Pickable[]>();
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [count, setCount] = useState("1");
  const teams = Number(count) || 1;

  useEffect(() => {
    let live = true;
    loadRoster({ data: organizationId }).then(
      (roster) => live && setPeople(roster.people),
      (error: unknown) => live && setProblem(errorOf(error, "Couldn't load the people.")),
    );
    return () => {
      live = false;
    };
  }, [organizationId, setProblem]);

  async function create() {
    // Each name has room for its number.
    const wrong = teamNameProblem(teams > 1 ? `${name.trim() && name} ${teams}` : name);
    if (wrong) return setProblem(wrong);
    if (teams > MOST_GROUPS) return setProblem(`Make at most ${MOST_GROUPS} teams at a time.`);
    const groups = split(teams > 1 ? shuffled(picked) : picked, teams).map((group, i) => ({
      name: teams > 1 ? `${name.trim()} ${i + 1}` : name.trim(),
      people: group,
    }));
    if (await change(() => newGroups({ data: { organizationId, groups } }))) onClose();
  }

  const most = Math.ceil(picked.length / teams);
  const least = Math.floor(picked.length / teams);
  return (
    <form
      className="grid gap-4 rounded-xl bg-card p-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void create();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <LabeledField label="Name" htmlFor="groups-name">
          <Input
            id="groups-name"
            autoFocus
            autoComplete="off"
            className="h-8 text-sm"
            maxLength={MAX_TEAM_NAME}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </LabeledField>
        <LabeledField label="Number of teams" htmlFor="groups-count">
          <Input
            id="groups-count"
            inputMode="numeric"
            className="h-8 text-sm"
            maxLength={2}
            value={count}
            onChange={(event) => setCount(event.target.value.replace(/\D/g, ""))}
          />
        </LabeledField>
      </div>
      {people && <PickPeople people={people} picked={picked} onPick={setPicked} />}
      <p className="text-sm text-muted-fg">
        {teams > 1
          ? `${picked.length} picked, ${least === most ? most : `${least} or ${most}`} in each team at random. `
          : `${picked.length} picked. `}
        You're in {teams > 1 ? "each team" : "the team"} too. People join without an invitation.
      </p>
      <FieldError className="text-sm">{problem}</FieldError>
      <div className="flex gap-2">
        <Button
          type="submit"
          size="lg"
          disabled={busy}
          disabledWhy={!people ? "Add people first" : undefined}
        >
          {teams > 1 ? `Create ${teams} Teams` : "Create Team"}
        </Button>
        <Button size="lg" variant="ghost" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

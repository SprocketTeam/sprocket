import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Section } from "#lib/account/Section.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { newTeam } from "./actions.ts";
import { MAX_TEAM_NAME, reserveOf, teamNameProblem } from "./rules.ts";
import { ReserveInput } from "./TeamStorage.tsx";
import { useChange } from "./useChange.ts";

export function CreateTeam({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [typed, setTyped] = useState("");
  const { change, busy, problem, setProblem } = useChange();

  async function create() {
    const wrong = teamNameProblem(name);
    if (wrong) return setProblem(wrong);
    const mb = reserveOf(typed);
    if (mb === undefined) return setProblem("Enter a whole number of MB.");
    await change(async () => {
      const { id } = await newTeam({ data: { name, mb } });
      await navigate({ to: "/dashboard/teams/$id", params: { id } });
    });
  }

  return (
    <Section title="Create a team">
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
          htmlFor="team-name"
          description="People you invite see it, with your username."
        >
          <Input
            id="team-name"
            autoFocus
            autoComplete="off"
            maxLength={MAX_TEAM_NAME}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </LabeledField>
        <LabeledField
          label="Storage reserve (optional)"
          htmlFor="new-team-reserve"
          description="Part of your storage that only this team can use."
        >
          <ReserveInput
            id="new-team-reserve"
            value={typed}
            onChange={(event) => setTyped(event.target.value.trim())}
          />
        </LabeledField>
        <FieldError className="text-sm">{problem}</FieldError>
        <div className="flex gap-2">
          <Button type="submit" size="lg" disabled={busy}>
            Create Team
          </Button>
          <Button type="button" size="lg" variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Section>
  );
}

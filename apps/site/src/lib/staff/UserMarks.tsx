import { FieldError } from "@sprocket/ui/chrome/field";
import { Section } from "#lib/account/Section.tsx";
import { BADGES, readBadge, type Badge } from "@sprocket/ui/lib/badges";
import { useChange } from "#lib/teams/useChange.ts";
import { Choices } from "#lib/ui/Choices.tsx";
import { LabeledCheckbox } from "#lib/ui/LabeledCheckbox.tsx";
import { changeUser } from "./marks.ts";

const NONE = "none";

/** What only elevated staff change about an account. */
export function UserMarks({
  id,
  badge,
  switching,
}: {
  id: string;
  badge: Badge | null;
  switching: boolean;
}) {
  const { change, busy, problem } = useChange();
  const send = (data: { badge?: Badge | null; switching?: boolean }) => {
    if (!busy) void change(() => changeUser({ data: { id, ...data } }));
  };
  return (
    <>
      <Section title="Badge">
        <Choices
          label="Badge"
          options={[{ id: NONE, name: "None" }, ...BADGES]}
          picked={badge ?? NONE}
          onPick={(next) => send({ badge: readBadge(next) })}
        />
      </Section>
      <Section title="Accounts">
        <LabeledCheckbox
          label="Can switch between accounts"
          checked={switching}
          onChange={(on) => send({ switching: on })}
        />
        <FieldError className="text-sm">{problem}</FieldError>
      </Section>
    </>
  );
}
